import { withoutGenerated } from '@cod/testing';
import { INVENTORY_ERROR_CODES as C, IMPORT_MAX_BYTES, STOCK_SHEET_PART_MAX, type StockSheetResult } from '@cod/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { SHEET_ACTIVITY_LOG, type SheetActivityLog } from '../../domain/ports/stock-sheet.port';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { seenIn, stockSheetKit } from './stock-sheet-kit';

const suite = orderStockSuite(1008);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const sheets = stockSheetKit(suite, dispatching);

const HEADER = 'variant_id,sku,quantity,low_quantity,price';
const LOCK_STOCK_SQL = 'SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE';
const BOTH_KEYS = ['inventory.stock.view', 'inventory.stock.import', 'inventory.stock.export'] as const;

describe('the stock sheet', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const countedNow = async (title: string, row: object = {}) => {
    const { variantId } = await stock.productOf(title);
    return stock.counted({ variantId, quantity: 5, price: 900, lowQuantity: 2, ...row });
  };
  const sheetActivity = (action: string) =>
    kit.sql<{ entityId: string; diff: Record<string, unknown> }>(
      `SELECT "entityId", diff FROM activity_log WHERE action = $1 AND "businessId" = $2 ORDER BY "createdAt", id`,
      [action, a().businessId],
    );

  beforeAll(async () => {
    await countedNow('=HYPERLINK("http://example.test")');
  });

  it.each(['csv', 'xlsx'] as const)('comes back from an exported %s file with no movement', async (format) => {
    const { variantId } = await countedNow(`Exported as ${format}`);

    const { response, bytes, rows } = await sheets.exported(format);
    const { importId } = await sheets.uploadedBytes(bytes, format);
    const preview = await sheets.previewed(importId);

    expect(response.headers.get('x-export-truncated')).toBe('false');
    expect(rows[0]).toEqual(['variant_id', 'sku', 'name', 'quantity', 'low_quantity', 'price']);
    expect(rows.find(([id]) => id === variantId)?.slice(3)).toEqual(['5', '2', '900']);
    expect(rows.flat().filter((cell) => cell.startsWith('='))).toEqual([]);
    expect(preview).toMatchObject({ changes: [], problems: [], unchangedCount: rows.length - 1 });
    expect((await stock.journalOf(variantId)).map(({ reason }) => reason)).toEqual(['received']);
  });

  it('is previewed without a write, then sets counts, prices and levels, and is deleted', async () => {
    const counted = await countedNow('Counted before');
    const { variantId: fresh } = await stock.productOf('Never counted');
    const { importId, key } = await sheets.uploaded(HEADER, `${counted.variantId},,3,1,950`, `${fresh},,4,,`);
    const before = await stock.writtenIn(a());

    const preview = await sheets.previewed(importId);
    const unwritten = await stock.writtenIn(a());
    const result = await sheets.confirmed(importId, preview);

    expect(unwritten).toEqual(before);
    expect(result).toEqual({ appliedCount: 2, unchangedCount: 0, problems: [], requests: 1 });
    expect(await kit.levelOf(counted.variantId)).toMatchObject({ onHand: 3 });
    expect((await stock.journalOf(counted.variantId)).at(-1)).toMatchObject({
      ...{ reason: 'stock_count', direction: 'out', quantity: 2, unitCost: 950, previousUnitCost: 900 },
    });
    expect((await stock.journalOf(fresh)).map(({ reason }) => reason)).toEqual(['stock_count']);
    expect(await sheets.storage().head(key)).toBeNull();
    expect((await sheetActivity('inventory.stock.imported')).at(-1)).toEqual({
      entityId: importId,
      diff: { rowCount: 2 },
    });
  });

  it('leaves alone what was sent after the preview, and says so', async () => {
    const { variantId } = await kit.counted('Sold meanwhile');
    const order = await kit.ordered(variantId);
    const { importId } = await sheets.uploaded(HEADER, `${variantId},,9,,`);
    const preview = await sheets.previewed(importId);
    await kit.handed(order);
    await kit.consume(order);
    const sent = await kit.levelOf(variantId);

    const { appliedCount, problems } = await sheets.confirmed(importId, preview);

    expect([appliedCount, problems.map(({ problem }) => problem)]).toEqual([0, ['stock-moved']]);
    expect(await kit.levelOf(variantId)).toEqual(sent);
    await kit.expectBooksToAgree(variantId);
  });

  it('is applied once by two confirms at the same time', async () => {
    const { variantId } = await countedNow('Confirmed twice');
    const { importId } = await sheets.uploaded(HEADER, `${variantId},,8,,`);
    const preview = await sheets.previewed(importId);

    const answers = await Promise.all([1, 2].map(() => sheets.askToConfirm(importId, seenIn(preview))));

    expect(answers.filter(({ status }) => status === 200).length).toBeGreaterThan(0);
    expect((await stock.journalOf(variantId)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['received', 5],
      ['stock_count', 3],
    ]);
  });

  it('is refused when its file changed after the preview', async () => {
    const { variantId } = await countedNow('Changed file');
    const { importId, key } = await sheets.uploaded(HEADER, `${variantId},,8,,`);
    const preview = await sheets.previewed(importId);
    await sheets.storage().write(key, new TextEncoder().encode(`${HEADER}\n${variantId},,99,,`), 'text/csv');

    const { status, body } = await sheets.askToConfirm(importId, seenIn(preview));

    expect([status, body['code']]).toEqual([409, C.SHEET_CHANGED]);
    expect(await kit.levelOf(variantId)).toMatchObject({ onHand: 5 });
  });

  it('refuses a formula, a negative count and a SKU of another store by row, and applies the rest', async () => {
    const [first, second] = a().stores;
    await stock.asOwnerOf(a(), second);
    await stock.productOf('Of the other store', { sku: 'OTHER-STORE' });
    await stock.asOwnerOf(a(), first);
    const [good, formula, negative] = [await countedNow('Good'), await countedNow('F'), await countedNow('N')];
    const { importId } = await sheets.uploaded(
      HEADER,
      `${good.variantId},,6,,`,
      `${formula.variantId},,=1+1,,`,
      `${negative.variantId},,-1,,`,
      ',OTHER-STORE,3,,',
    );

    const { appliedCount, problems } = await sheets.confirmed(importId, await sheets.previewed(importId));

    expect([appliedCount, problems.map(({ row, problem }) => [row, problem])]).toEqual([
      1,
      [
        [3, 'not-a-whole-number'],
        [4, 'quantity'],
        [5, 'not-found'],
      ],
    ]);
  });

  it('is applied a part at a time, and goes on after a part that failed as a whole', async () => {
    const ids: string[] = [];
    for (let index = 0; index <= STOCK_SHEET_PART_MAX; index += 1) {
      ids.push((await stock.productOf(`Many ${String(index)}`)).variantId);
    }
    const last = ids.at(-1) ?? '';
    const { importId, key } = await sheets.uploaded(HEADER, ...ids.map((id) => `${id},,1,,`));
    const body = seenIn(await sheets.previewed(importId));
    const log = vi.spyOn(suite.app.get<SheetActivityLog>(SHEET_ACTIVITY_LOG), 'recordSheet');

    const first = (await sheets.askToConfirm(importId, body)).body as unknown as StockSheetResult;
    log.mockRejectedValueOnce(new Error('the database went away'));
    const failed = await sheets.askToConfirm(importId, { ...body, after: first.nextAfter });
    const [afterFailure, kept] = [await stock.journalOf(last), await sheets.storage().head(key)];
    const second = (await sheets.askToConfirm(importId, { ...body, after: first.nextAfter })).body;
    log.mockRestore();

    expect(first).toMatchObject({ appliedCount: STOCK_SHEET_PART_MAX, leftCount: 1, nextAfter: ids.length });
    expect([failed.status, afterFailure, kept === null]).toEqual([500, [], false]);
    expect(second).toMatchObject({ appliedCount: 1, leftCount: 0, nextAfter: null });
    expect(await sheets.storage().head(key)).toBeNull();
    expect((await stock.journalOf(last)).map(({ quantity }) => quantity)).toEqual([1]);
  });

  it('changes nothing for a member who sends no versions, or made-up ones', async () => {
    const { variantId } = await countedNow('Forged');
    const { importId, key } = await sheets.uploaded(HEADER, `${variantId},,8,,`);
    const { etag } = await sheets.previewed(importId);

    const omitted = await sheets.askToConfirm(importId, { etag });
    const forged = await sheets.askToConfirm(importId, { etag, seen: { [variantId]: 'made-up' } });
    await sheets.storage().write(key, new TextEncoder().encode(`${HEADER}\n${variantId},,8,,`), 'text/csv');
    const again = (await sheets.previewed(importId)).etag;
    const none = await sheets.askToConfirm(importId, { etag: again, seen: {} });

    expect([omitted.status, omitted.body['code']]).toEqual([422, C.INVALID_INPUT]);
    for (const { body } of [forged, none]) {
      expect(body).toMatchObject({ appliedCount: 0, problems: [{ problem: 'stock-moved' }] });
    }
    expect(await kit.levelOf(variantId)).toMatchObject({ onHand: 5 });
  });

  it.each([
    ['the dispatch', ['dispatch', 'sheet'], 3],
    ['the sheet', ['sheet', 'dispatch'], 7],
  ] as const)('and a dispatch of the same variant wait for each other, %s first', async (_case, turns, left) => {
    const { variantId } = await kit.counted(`Sheet and dispatch, ${turns[0]} first`);
    const order = await kit.ordered(variantId);
    const { importId } = await sheets.uploaded(HEADER, `${variantId},,9,,`);
    const body = seenIn(await sheets.previewed(importId));
    const sides = {
      dispatch: (): Promise<unknown> => kit.handed(order),
      sheet: (): Promise<unknown> => sheets.askToConfirm(importId, body),
    };

    const finished = await kit.whileHeld(
      LOCK_STOCK_SQL,
      variantId,
      turns.map((turn) => sides[turn]),
    );
    await kit.consume(order);

    expect(finished.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: left, allocated: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('refuses a file that is too large, is no spreadsheet, or was never sent', async () => {
    const png = await sheets.uploadedBytes(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3]));
    const tooLarge = await sheets.askToUpload(IMPORT_MAX_BYTES + 1);
    const unsent = await sheets.askToPreview('9007199254740881');

    expect([tooLarge.status, unsent.status, unsent.body['code']]).toEqual([422, 404, C.SHEET_NOT_FOUND]);
    expect((await sheets.askToPreview(png.importId)).body['code']).toBe(C.SHEET_UNREADABLE);
  });

  it("answers another business's sheet, and one of the business's other store, as an unknown one", async () => {
    const { variantId } = await countedNow('Guarded sheet');
    const { importId } = await sheets.uploaded(HEADER, `${variantId},,8,,`);
    const preview = await sheets.previewed(importId);

    const answers = [];
    for (const signIn of [() => stock.asOwnerOf(suite.fixtures.b), () => stock.asOwnerOf(a(), a().stores[1])]) {
      await signIn();
      answers.push(await sheets.askToPreview(importId), await sheets.askToConfirm(importId, seenIn(preview)));
    }
    await stock.asOwnerOf(a());

    expect(answers.map(({ status, body }) => [status, body['code']])).toEqual(
      answers.map(() => [404, C.SHEET_NOT_FOUND]),
    );
    expect(await kit.levelOf(variantId)).toMatchObject({ onHand: 5 });
  });

  it('gives a member without prices a file without them, and refuses theirs with a price column', async () => {
    const { variantId } = await countedNow('Hidden price', { price: 98_765 });
    await dispatching.api().asMember(a(), BOTH_KEYS);

    const { rows } = await sheets.exported();
    const { importId } = await sheets.uploaded(HEADER, `${variantId},,5,,1`);
    const refused = await sheets.askToPreview(importId);
    await stock.asOwnerOf(a());

    expect(rows[0]).toEqual(['variant_id', 'sku', 'name', 'quantity', 'low_quantity']);
    expect(withoutGenerated(JSON.stringify(rows))).not.toContain('98765');
    expect([refused.status, refused.body['code']]).toEqual([403, C.SHEET_PRICE_FORBIDDEN]);
    expect(withoutGenerated(refused.text)).not.toContain('98765');
    expect(withoutGenerated(JSON.stringify(await sheetActivity('inventory.stock.exported')))).not.toMatch(
      /price|98765/iu,
    );
  });

  it.each([
    ['its own key', ['inventory.stock.view']],
    ['the key to see stock', ['inventory.stock.import', 'inventory.stock.export']],
  ] as const)('is closed to a member without %s', async (_case, keys) => {
    const { importId } = await sheets.uploaded(HEADER);
    await dispatching.api().asMember(a(), keys);

    const answers = [
      (await sheets.askToExport()).status,
      (await sheets.askToUpload(10)).status,
      (await sheets.askToPreview(importId)).status,
      (await sheets.askToConfirm(importId, { etag: 'x', seen: {} })).status,
    ];
    await stock.asOwnerOf(a());

    expect(answers).toEqual([403, 403, 403, 403]);
  });
});

import { TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { RETURN_ERROR_CODES as C, type ReturnRow, RETURN_ROUTES as R } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { DISPATCH_FAKES } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { ReturnRecordEntity } from '../../infrastructure/return-record.entity';
import { keysSelect, type MatchSearch } from '../../infrastructure/returns-list.query';
import { listKit } from './list-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1008);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...processKit(dispatching),
  ...listKit(suite, dispatching),
};

describe('the returns list (P5.S3)', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  // The search's word operator: a migration creates it, `synchronize` does not.
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  });
  beforeEach(async () => {
    await kit.api().asOwner(a());
    await kit.forgetReturns();
  });

  it('shows both returns of one order, each in its view, and counts them', async () => {
    // Arrange
    const order = await kit.confirmed(a().stores[0], 3);
    await kit.dispatched(order);
    await kit.set(order.codOrderId, `status = 'Delivered', "deliveredAt" = now()`);
    await kit.api().asOwner(a());
    const itemId = await kit.lineOf(order.codOrderId);
    const goods = await kit.goodsOf(order.codOrderId);
    const done = await kit.opened(order.codOrderId, { itemId, quantity: 2 });
    await kit.processReturn(done, { products: [{ ...goods, totalQuantity: 2, damageQuantity: 1 }] });
    const waiting = await kit.opened(order.codOrderId, { itemId, quantity: 1 });

    // Act
    const all = await kit.list();
    const views = [await kit.idsOf({ view: 'to-process' }), await kit.idsOf({ view: 'processed' })];
    const counts = await kit.counts();
    const row = (await kit.one(done)).body as unknown as ReturnRow;

    // Assert
    expect(all.items.map(({ id }) => id)).toEqual([waiting, done]);
    expect(views).toEqual([[waiting], [done]]);
    expect(counts).toEqual([1, 1, 2]);
    expect(row).toEqual(all.items[1]);
    const [stored] = await kit
      .api()
      .sql<Record<string, string>>('SELECT * FROM cod_order WHERE id = $1', [order.codOrderId]);
    expect(row).toEqual({
      id: done,
      codOrderId: order.codOrderId,
      storeId: order.storeId,
      orderNumber: stored?.['orderNumber'],
      customerName: stored?.['customerName'],
      phoneE164: stored?.['phoneE164'],
      wilayaCode: stored?.['wilayaCode'],
      kind: 'after-delivery',
      carrier: { name: expect.any(String) as string, system: DISPATCH_FAKES.finds },
      trackingNumber: stored?.['trackingNumber'],
      openedAt: expect.any(String) as string,
      processedAt: expect.any(String) as string,
      items: [{ ...goods, label: expect.any(String) as string, quantity: 2, packs: [] }],
      result: [{ ...goods, restockQty: 1, damagedQty: 1, missingQty: 0 }],
      cancellable: false,
    });
    expect(all.items[0]).toMatchObject({ processedAt: null, result: null, cancellable: true });
  });

  it('adds up the lines of one variant', async () => {
    // Arrange
    const { codOrderId } = await kit.delivered(2);
    const itemId = await kit.lineOf(codOrderId);
    const gift = await kit.addGift(codOrderId, 1);

    // Act
    const returnId = await kit.opened(codOrderId, { itemId, quantity: 2 }, { itemId: gift, quantity: 1 });

    // Assert
    const row = (await kit.one(returnId)).body as unknown as ReturnRow;
    expect(row.items.map(({ quantity }) => quantity)).toEqual([3]);
  });

  it('lists an exchange once it is open, never while planned or void', async () => {
    // Arrange
    const original = await kit.delivered();
    const exchange = await kit.exchanged(original, [{ itemId: await kit.lineOf(original.codOrderId), quantity: 1 }]);
    await kit.tracked(exchange.codOrderId, 'EX-1');
    const id = (await kit.returnsOf(original.codOrderId))[0]?.id ?? '';
    await kit.api().asOwner(a());
    const seen = async () => [await kit.idsOf(), (await kit.counts())[2], (await kit.one(id)).status];

    // Act
    const planned = await seen();
    await kit.api().sql(`UPDATE return_record SET state = 'void' WHERE id = $1`, [id]);
    const voided = await seen();
    await kit.api().sql(`UPDATE return_record SET state = 'open', "openedAt" = now() WHERE id = $1`, [id]);
    const open = await seen();

    // Assert
    expect([planned, voided, open]).toEqual([
      [[], 0, 404],
      [[], 0, 404],
      [[id], 1, 200],
    ]);
    expect((await kit.list()).items[0]).toMatchObject({ kind: 'exchange', trackingNumber: 'EX-1' });
    expect(await kit.idsOf({ q: 'ex-1' })).toEqual([id]);
  });

  it('filters by store, wilaya, product and search, rows and counts alike', async () => {
    // Arrange
    const first = await kit.anOpenReturn();
    const second = await kit.anOpenReturn(1, a().stores[1]);
    await kit.set(second.codOrderId, `"wilayaCode" = '31', "phoneE164" = '+213555120031'`);
    await kit.tracked(second.codOrderId, 'YAL-AB31');
    const { productId } = await kit.goodsOf(second.codOrderId);
    const queries: Record<string, string>[] = [
      { storeIds: a().stores[1].id },
      { wilayaCodes: '31' },
      { productId },
      { q: 'yal-ab31' },
      { q: await kit.orderNumberOf(second.codOrderId) },
      { q: '0555 12 00 31' },
    ];

    // Act
    const found = [];
    for (const query of queries) found.push([await kit.idsOf(query), (await kit.counts(query))[2]]);

    // Assert
    expect(found).toEqual(queries.map(() => [[second.returnId], 1]));
    expect((await kit.idsOf()).sort()).toEqual([first.returnId, second.returnId].sort());
    expect(await kit.idsOf({ q: 'nothing-like-it' })).toEqual([]);
  });

  it.each(['newest', 'oldest'])('pages %s first both ways, equal opening times kept apart by id', async (sort) => {
    // Arrange
    const ids = [];
    for (let made = 0; made < 4; made += 1) ids.push((await kit.anOpenReturn()).returnId);
    for (const id of ids.slice(0, 3)) await kit.openedAt(id, '2026-12-01T10:00:00.000123Z');
    const ordered = sort === 'newest' ? [...ids].reverse() : ids;

    // Act
    const one = await kit.list({ sort, limit: '2' });
    const two = await kit.list({ sort, limit: '2', after: one.pageInfo.endCursor ?? '' });
    const back = await kit.list({ sort, limit: '2', before: two.pageInfo.startCursor ?? '' });

    // Assert
    const pages = [one, two, back].map(({ items }) => items.map(({ id }) => id));
    expect(pages).toEqual([ordered.slice(0, 2), ordered.slice(2), ordered.slice(0, 2)]);
    expect([one.pageInfo.hasNextPage, two.pageInfo.hasNextPage, back.pageInfo.hasPreviousPage]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('counts opening days as Algiers does', async () => {
    // Arrange: 00:30 on 20 December in Algiers is still the 19th in UTC.
    const { returnId } = await kit.anOpenReturn();
    await kit.openedAt(returnId, '2026-12-19T23:30:00Z');

    // Act
    const found = [
      await kit.idsOf({ openedFrom: '2026-12-20', openedTo: '2026-12-20' }),
      await kit.idsOf({ openedTo: '2026-12-19' }),
      await kit.idsOf({ openedFrom: '2026-12-21' }),
    ];

    // Assert
    expect(found).toEqual([[returnId], [], []]);
  });

  it('keeps the name of a variant deleted since', async () => {
    // Arrange
    const { codOrderId, returnId } = await kit.anOpenReturn();
    const { variantId } = await kit.goodsOf(codOrderId);
    const deleted = (value: string) =>
      kit.api().sql(`UPDATE product_variant SET "deletedAt" = ${value} WHERE id = $1`, [variantId]);
    await deleted('now()');

    // Act
    const row = (await kit.one(returnId)).body as unknown as ReturnRow;
    await deleted('NULL');

    // Assert
    expect(row.items).toEqual([expect.objectContaining({ variantId, label: expect.any(String) as string })]);
  });

  it('names no carrier for a return without a carrier account', async () => {
    // Arrange
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.set(codOrderId, `"carrierAccountId" = NULL, "trackingNumber" = NULL`);

    // Act
    const row = (await kit.one(returnId)).body as unknown as ReturnRow;

    // Assert
    expect(row).toMatchObject({ carrier: null, trackingNumber: null });
  });

  it("never lends an exchange the first parcel's number while its own has none", async () => {
    // Arrange
    const original = await kit.delivered();
    await kit.tracked(original.codOrderId, 'FIRST-1');
    await kit.exchanged(original, [{ itemId: await kit.lineOf(original.codOrderId), quantity: 1 }]);
    await kit.api().sql(`UPDATE return_record SET state = 'open', "openedAt" = now()`);
    await kit.api().asOwner(a());

    // Act
    const [row] = (await kit.list()).items;

    // Assert
    expect(row).toMatchObject({ kind: 'exchange', carrier: null, trackingNumber: null });
  });

  it('refuses reversed opening days, as the orders list does', async () => {
    // Act
    const answer = await kit.get(R.list, { openedFrom: '2026-12-21', openedTo: '2026-12-20' });

    // Assert
    expect(codeOf(answer)).toEqual([422, C.INVALID_INPUT]);
  });

  it('refuses a filter or cursor it does not know', async () => {
    // Act
    const answers = [await kit.get(R.list, { after: 'nonsense' }), await kit.get(R.counts, { view: 'void' })];

    // Assert
    expect(answers.map(codeOf)).toEqual(Array(2).fill([422, C.INVALID_INPUT]));
  });

  /** 5000 processed returns of one order, analyzed: enough that walking an index beats sorting them. */
  const manyProcessed = async (): Promise<void> => {
    const { codOrderId, returnId } = await kit.anOpenReturn();
    await kit.process(returnId);
    await kit.api().sql(
      `INSERT INTO return_record (id, "businessId", "storeId", "codOrderId", kind, state, "openedAt", "processedAt",
         "processedById", "createdAt")
       SELECT 9100000000 + n, "businessId", "storeId", "codOrderId", kind, state, "openedAt" - n * interval '1 minute',
         "processedAt", "processedById", "createdAt"
       FROM return_record, generate_series(1, 5000) n WHERE "codOrderId" = $1`,
      [codOrderId],
    );
    await kit.api().sql('ANALYZE return_record');
    await kit.api().sql('ANALYZE cod_order');
  };

  const planOf = (search: MatchSearch, limit: number): Promise<string> =>
    kit.inTransaction(async (scope) => {
      const records = suite.app.get(TenantRepositoryFactory).for(ReturnRecordEntity);
      const reach = { allStoreIds: [a().stores[0].id] };
      const [sql, parameters] = keysSelect({ scope, records, reach }, search, { limit }).getQueryAndParameters();
      const plan = await kit.api().sql<Record<string, string>>(`EXPLAIN ${sql}`, parameters);
      return plan.map((line) => line['QUERY PLAN']).join('\n');
    });

  it('reads a page of a view through the state index', async () => {
    // Arrange
    await manyProcessed();

    // Act
    const plan = await planOf({ states: ['processed'], sort: 'newest' }, 21);

    // Assert
    expect(plan).toMatch(/Index Scan( Backward)? using return_record_list/);
  });

  it('reads the returns of scanned orders through their order indexes, not the list', async () => {
    // Arrange
    await manyProcessed();

    // Act: an order id no return names, as a lookup of a code finds few.
    const plan = await planOf({ states: ['processed'], sort: 'oldest', orderIds: ['1'] }, 1);

    // Assert
    expect(plan).toMatch(/return_record_(order|exchange)/);
    expect(plan).not.toMatch(/return_record_list|Seq Scan on return_record/);
  });
});

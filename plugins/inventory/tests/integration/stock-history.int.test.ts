import type { StockHistoryPage } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { leftAlone } from '../../domain/movement-types';
import { StockHistoryQuery } from '../../infrastructure/stock-history.query';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { planOf, rowsRead } from './plan-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(937);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const journal = stockKit(suite, dispatching);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const OLDER_ENTRIES = 5_000;

describe('the stock history', { timeout: TEST_TIMEOUT_MS }, () => {
  let variantId = '';
  let order: ConfirmedOrder;
  const reasonsOf = ({ items }: StockHistoryPage) => items.map(({ reason }) => reason);

  beforeAll(async () => {
    const shirt = await kit.counted('Shirt');
    variantId = shirt.variantId;
    await stock.adjust(shirt.itemId, { delta: 3, reason: 'correction', note: 'Found behind the shelf' });
    await stock.edit(shirt.itemId, { price: 1_000 });
    order = await kit.ordered(variantId);
    await kit.handed(order);
    await kit.consume(order);
    await kit.counted('Cap');
  });

  it('tells every movement of a variant, newest first, with who, why and which order', async () => {
    const { items: entries, nextCursor } = await reads.history({ variantId });

    expect(entries.map(({ kind, reason, direction, quantity }) => [kind, reason, direction, quantity])).toEqual([
      ['units', 'order_dispatched', 'out', 2],
      ['price', 'price_change', 'none', null],
      ['units', 'correction', 'in', 3],
      ['units', 'received', 'in', 5],
    ]);
    expect(nextCursor).toBeNull();
    expect(entries[0]?.order).toMatchObject({ id: order.codOrderId, orderNumber: expect.any(String) as string });
    expect(entries[1]).toMatchObject({ price: 1_000, previousPrice: 900, order: null });
    expect(entries[2]).toMatchObject({ note: 'Found behind the shelf', itemName: expect.any(String) as string });
    expect(entries[2]?.member?.name).toEqual(expect.stringMatching(/\S/u));
  });

  it.each([
    ['a reason', { reasons: 'correction,price_change' }, ['price_change', 'correction']],
    ['a direction', { direction: 'out' }, ['order_dispatched']],
    ['days before anything happened', { to: '2020-01-01' }, []],
    ['days after everything', { from: '2100-01-01' }, []],
  ])('is narrowed by %s', async (_case, query, reasons) => {
    expect(reasonsOf(await reads.history({ variantId, ...query }))).toEqual(reasons);
  });

  it('merges the entries of several reasons, newest first', async () => {
    const { items } = await reads.history({ reasons: 'received,correction,price_change' });

    expect(items.map(({ reason }) => reason)).toEqual(['received', 'price_change', 'correction', 'received']);
  });

  it('walks its pages without repeating or missing an entry', async () => {
    const first = await reads.history({ limit: '3' });
    const second = await reads.history({ limit: '3', cursor: first.nextCursor ?? '' });
    const whole = await reads.history();

    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([3, 2, null]);
    expect([...first.items, ...second.items]).toEqual(whole.items);
  });

  it('says a correction left a later count alone, never that 0 units moved', async () => {
    const item = { storeId: kit.a().stores[0].id, variantId, name: 'Shirt', sku: '' };
    const draft = journal.draftFor(kit.a(), { ...leftAlone('return_reversed', 'shelf'), item });
    await journal.inTransaction(kit.a(), (scope) => journal.record(scope, draft));

    const { items: entries } = await reads.history({ variantId, reasons: 'return_reversed' });

    expect(entries).toEqual([expect.objectContaining({ kind: 'counted-since', quantity: null })]);
  });

  it('names no order to a member who may not see orders', async () => {
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view']);

    const { items: entries } = await reads.history({ variantId, reasons: 'order_dispatched' });
    await stock.asOwnerOf(kit.a());

    expect(entries).toEqual([expect.objectContaining({ order: null, quantity: 2 })]);
  });

  it('answers another business nothing, whatever variant it names', async () => {
    await stock.asOwnerOf(kit.b());

    const answers = [await reads.history(), await reads.history({ variantId })];
    await stock.asOwnerOf(kit.a());

    expect(answers.map(({ items }) => items)).toEqual([[], []]);
  });

  it("reads no other business's entries through its cursor", async () => {
    const { nextCursor } = await reads.history({ limit: '1' });
    await stock.asOwnerOf(kit.b());

    const { items } = await reads.history({ cursor: nextCursor ?? '' });
    await stock.asOwnerOf(kit.a());

    expect([nextCursor === null, items]).toEqual([false, []]);
  });

  it('reads a page and not the whole journal', async () => {
    const [store] = kit.a().stores;
    await kit.sql(`
      INSERT INTO inventory_movement SELECT (jsonb_populate_record(m, jsonb_build_object('id', 900000000000 + n,
        'recordedAt', m."recordedAt" - n * interval '1 millisecond'))).*
        FROM inventory_movement m, generate_series(1, ${String(OLDER_ENTRIES)}) n
        WHERE m.id = (SELECT id FROM inventory_movement WHERE "storeId" = ${store.id} ORDER BY "recordedAt" LIMIT 1);
      ANALYZE inventory_movement;`);
    const select = suite.app
      .get(StockHistoryQuery)
      .ofStoreSelect(await dispatching.api().scopeOf(kit.a()), { storeId: store.id }, { limit: 51 });

    const plan = await planOf(kit.sql, select.getQueryAndParameters() as [string, unknown[]]);

    expect(rowsRead(plan, 'inventory_movement')).toBeLessThan(200);
  });

  it.each(['theft_or_loss', 'correction'] as const)('reads only the entries of the rare reason %s', async (reason) => {
    const select = suite.app
      .get(StockHistoryQuery)
      .ofStoreSelect(
        await dispatching.api().scopeOf(kit.a()),
        { storeId: kit.a().stores[0].id, reasons: [reason] },
        { limit: 51 },
      );

    const plan = await planOf(kit.sql, select.getQueryAndParameters() as [string, unknown[]]);

    expect(rowsRead(plan, 'inventory_movement')).toBeLessThan(200);
  });
});

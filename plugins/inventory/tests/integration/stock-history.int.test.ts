import { INVENTORY_ROUTES, type StockHistoryPage } from '@cod/shared';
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
const FORWARD = { limit: 51 };
const BACK = { limit: 51, before: { recordedAt: new Date(0), id: '0' } };
type Select = Parameters<StockHistoryQuery['ofStoreSelect']>;

describe('the stock history', { timeout: TEST_TIMEOUT_MS }, () => {
  let variantId = '';
  let order: ConfirmedOrder;
  const reasonsOf = ({ items }: StockHistoryPage) => items.map(({ reason }) => reason);

  const entriesRead = async (filter: Select[1], window: Select[2]): Promise<number> => {
    const scope = await dispatching.api().scopeOf(kit.a());
    const select = suite.app.get(StockHistoryQuery).ofStoreSelect(scope, filter, window);
    const plan = await planOf(kit.sql, select.getQueryAndParameters() as [string, unknown[]]);
    return rowsRead(plan, 'inventory_movement');
  };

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
    const { items: entries, pageInfo } = await reads.history({ variantId });

    expect(entries.map(({ kind, reason, direction, quantity }) => [kind, reason, direction, quantity])).toEqual([
      ['units', 'order_dispatched', 'out', 2],
      ['price', 'price_change', 'none', null],
      ['units', 'correction', 'in', 3],
      ['units', 'received', 'in', 5],
    ]);
    expect(pageInfo).toMatchObject({ hasNextPage: false, hasPreviousPage: false });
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
    const second = await reads.history({ limit: '3', after: first.pageInfo.endCursor ?? '' });
    const whole = await reads.history();

    expect([first.items.length, second.items.length, second.pageInfo.hasNextPage]).toEqual([3, 2, false]);
    expect([...first.items, ...second.items]).toEqual(whole.items);
  });

  it('goes back through pages merged from several reasons and stores', async () => {
    const [store, other] = kit.a().stores;
    await stock.asOwnerOf(kit.a(), other);
    await kit.counted('Scarf');
    await stock.asOwnerOf(kit.a());
    const query = {
      reasons: 'received,correction,price_change',
      storeIds: `${store.id},${other.id}`,
      limit: '2',
    };
    const first = await reads.history(query);
    const second = await reads.history({ ...query, after: first.pageInfo.endCursor ?? '' });
    const third = await reads.history({ ...query, after: second.pageInfo.endCursor ?? '' });

    const toSecond = await reads.history({ ...query, before: third.pageInfo.startCursor ?? '' });
    const toFirst = await reads.history({ ...query, before: toSecond.pageInfo.startCursor ?? '' });

    expect([first, second, third].map(({ items }) => items.length)).toEqual([2, 2, 1]);
    expect(first.items[0]).toMatchObject({ storeId: other.id, reason: 'received' });
    expect([toFirst, toSecond]).toEqual([first, second]);
    expect(third.pageInfo).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
  });

  it('says a correction left a later count alone, never that 0 units moved', async () => {
    const item = { storeId: kit.a().stores[0].id, variantId, name: 'Shirt', sku: '' };
    const draft = journal.draftFor(kit.a(), { ...leftAlone('return_reversed', 'shelf'), item });
    await journal.inTransaction(kit.a(), (scope) => journal.record(scope, draft));

    const { items: entries } = await reads.history({ variantId, reasons: 'return_reversed' });

    expect(entries).toEqual([expect.objectContaining({ kind: 'counted-since', quantity: null })]);
  });

  it('tells what a packaging did only to who may see packaging, its price only to who may see prices', async () => {
    const packagingId = await stock.packaged({ name: 'Secret box' });
    const asOwner = (await reads.history()).items[0];
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view', 'inventory.packaging.view']);
    const withoutPrices = (await reads.history()).items[0];
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view', 'inventory.buy-prices']);
    const withoutPackaging = await reads.ask(INVENTORY_ROUTES.history, { limit: '100' });
    await stock.asOwnerOf(kit.a());

    const identity = { packagingId, variantId: null, productId: null, itemSku: null, itemName: 'Secret box' };
    expect(asOwner).toMatchObject({ ...identity, reason: 'received', quantity: 10, price: 50 });
    expect(withoutPrices).toMatchObject(identity);
    expect(withoutPrices).not.toHaveProperty('price');
    expect(withoutPackaging.status).toBe(200);
    expect(withoutPackaging.text).not.toContain('Secret box');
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
    const { endCursor } = (await reads.history({ limit: '1' })).pageInfo;
    const cursor = endCursor ?? '';
    await stock.asOwnerOf(kit.b());

    const answers = [await reads.history({ after: cursor }), await reads.history({ before: cursor })];
    await stock.asOwnerOf(kit.a());

    expect(cursor).not.toBe('');
    for (const { items, pageInfo } of answers) {
      expect([items, pageInfo.hasNextPage, pageInfo.hasPreviousPage]).toEqual([[], false, false]);
    }
  });

  it('reads a page and not the whole journal, forward and back', async () => {
    const [store] = kit.a().stores;
    await kit.sql(`
      INSERT INTO inventory_movement SELECT (jsonb_populate_record(m, jsonb_build_object('id', 900000000000 + n,
        'recordedAt', m."recordedAt" - n * interval '1 millisecond'))).*
        FROM inventory_movement m, generate_series(1, ${String(OLDER_ENTRIES)}) n
        WHERE m.id = (SELECT id FROM inventory_movement WHERE "storeId" = ${store.id} ORDER BY "recordedAt" LIMIT 1);
      ANALYZE inventory_movement;`);

    expect(await entriesRead({ storeId: store.id, seesPackaging: false }, FORWARD)).toBeLessThan(200);
    expect(await entriesRead({ storeId: store.id, seesPackaging: false }, BACK)).toBeLessThan(200);
  });

  it.each(['theft_or_loss', 'correction'] as const)('reads only the entries of the rare reason %s', async (reason) => {
    const filter = { storeId: kit.a().stores[0].id, seesPackaging: false, reasons: [reason] };

    expect(await entriesRead(filter, FORWARD)).toBeLessThan(200);
    expect(await entriesRead(filter, BACK)).toBeLessThan(200);
  });
});

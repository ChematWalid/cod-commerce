import { INVENTORY_ERROR_CODES as C, INVENTORY_ROUTES as R, STOCK_TOTAL_MAX, type StockListPage } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { StockRowsQuery } from '../../infrastructure/stock-rows.query';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { planOf, rowsRead } from './plan-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(936);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const EVERY_TITLE = ['At the carrier', 'Damaged', 'Out', 'Plenty', 'Running low'];
const OF_OTHERS = 20_000;
const OWN = 10_000;

describe('the stock list and its tiles', { timeout: TEST_TIMEOUT_MS }, () => {
  const counted = async (title: string, row: object) => {
    const { variantId } = await stock.productOf(title);
    return stock.counted({ variantId, quantity: 0, ...row });
  };
  const everyPage = async (limit: number): Promise<StockListPage[]> => {
    const pages: StockListPage[] = [];
    let after: Readonly<Record<string, string>> | null = {};
    while (after !== null) {
      const page: StockListPage = await reads.list({ limit: String(limit), ...after });
      pages.push(page);
      after = page.pageInfo.hasNextPage ? { after: page.pageInfo.endCursor ?? '' } : null;
    }
    return pages;
  };

  beforeAll(async () => {
    await counted('Plenty', { quantity: 50, price: 900, lowQuantity: 5 });
    await counted('Running low', { quantity: 3, price: 100, lowQuantity: 3 });
    await counted('Out', { lowQuantity: 1 });
    const { id } = await counted('Damaged', { quantity: 5 });
    await stock.adjust(id, { delta: -2, reason: 'damaged' });
    const { variantId } = await kit.counted('At the carrier');
    const order = await kit.ordered(variantId);
    await kit.handed(order);
    await kit.consume(order);
    await stock.productOf('Not counted');
  });

  it('lists every counted product, newest first, with where its units are', async () => {
    const { items: products, pageInfo } = await reads.list();
    const sent = products.find(({ title }) => title === 'At the carrier');

    expect(products.map(({ title }) => title).sort()).toEqual(EVERY_TITLE);
    expect(pageInfo).toMatchObject({ hasNextPage: false, hasPreviousPage: false });
    expect(products[0]?.title).toBe('At the carrier');
    expect(sent?.variants).toEqual([
      expect.objectContaining({ onHand: 3, allocated: 0, sellable: 3, atCarrier: 2, damaged: 0, price: 900 }),
    ]);
  });

  it.each([
    ['low', ['Out', 'Running low']],
    ['out', ['Out']],
    ['at-carrier', ['At the carrier']],
    ['damaged', ['Damaged']],
  ])('finds what is %s', async (status, titles) => {
    expect(await reads.namesOf({ status })).toEqual(titles);
  });

  it.each([
    ['a part of the title, whatever its case', 'RUNNING', ['Running low']],
    ['a character a pattern would read as anything', '%', []],
  ])('searches by %s', async (_case, q, titles) => {
    expect(await reads.namesOf({ q })).toEqual(titles);
  });

  it('walks its pages without repeating or missing a product', async () => {
    const pages = await everyPage(2);

    expect(pages.map(({ items }) => items.length)).toEqual([2, 2, 1]);
    expect(pages.flatMap(({ items }) => items)).toEqual((await reads.list()).items);
  });

  it('goes back through the pages it came by', async () => {
    const [first, second, third] = await everyPage(2);

    const toSecond = await reads.list({ limit: '2', before: third?.pageInfo.startCursor ?? '' });
    const toFirst = await reads.list({ limit: '2', before: toSecond.pageInfo.startCursor ?? '' });

    expect([toFirst, toSecond]).toEqual([first, second]);
    expect(third?.pageInfo).toMatchObject({ hasNextPage: false, hasPreviousPage: true });
  });

  it.each([R.list, R.history])('refuses to go both ways at once on %s', async (route) => {
    const cursor = route === R.list ? '9' : '2026-12-28T10:00:00.123Z_9';

    const { status, body } = await reads.ask(route, { after: cursor, before: cursor });

    expect([status, body['code']]).toEqual([422, C.INVALID_INPUT]);
  });

  it('counts in its tiles what the list shows', async () => {
    const variants = await reads.listed();
    const sumOf = (field: 'onHand' | 'atCarrier' | 'damaged'): number =>
      variants.reduce((sum, variant) => sum + (variant[field] ?? 0), 0);

    const tiles = await reads.summary();

    expect(tiles).toEqual({
      onShelf: { units: sumOf('onHand'), value: '48000', unitsWithoutPrice: 3 },
      sellable: { units: 59, value: '48000', unitsWithoutPrice: 3 },
      atCarrier: { units: sumOf('atCarrier'), value: '1800', unitsWithoutPrice: 0 },
      damaged: { units: sumOf('damaged'), value: '0', unitsWithoutPrice: 2 },
      lowCount: 2,
      outCount: 1,
    });
  });

  it('shows no price, value or count of units without one to a member who may not see prices', async () => {
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view']);

    const answers = [await reads.ask(R.list), await reads.ask(R.summary), await reads.ask(R.history)];
    await stock.asOwnerOf(kit.a());

    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    for (const { text } of answers) expect(text).not.toMatch(/"(price|previousPrice|value|unitsWithoutPrice)":/u);
  });

  it('cuts the list to the stores of the member and refuses them the whole business', async () => {
    const [first, second] = kit.a().stores;
    await dispatching.api().asMember(kit.a(), ['inventory.stock.view'], [second]);

    const own = await reads.list();
    const whole = await reads.ask(R.summary);
    const ofOwn = await reads.summary({ storeIds: second.id });
    const others = await Promise.all(
      [R.list, R.summary, R.history].map((route) => reads.ask(route, { storeIds: `${second.id},${first.id}` })),
    );
    await stock.asOwnerOf(kit.a());

    expect(own.items).toEqual([]);
    expect([whole.status, whole.body['code']]).toEqual([403, C.EVERY_STORE_NEEDED]);
    expect(ofOwn.onShelf).toEqual({ units: 0 });
    expect(others.map(({ status, body }) => [status, body['code']])).toEqual(
      others.map(() => [403, C.STORE_STOCK_FORBIDDEN]),
    );
  });

  it("answers another business's store as an unknown one, and lists nothing of it", async () => {
    await stock.asOwnerOf(kit.b());

    const own = await reads.list();
    const foreign = await reads.ask(R.list, { storeIds: kit.a().stores[0].id });
    const unknown = await reads.ask(R.list, { storeIds: '9007199254740881' });
    await stock.asOwnerOf(kit.a());

    expect(own.items).toEqual([]);
    expect([foreign.status, foreign.body]).toEqual([403, unknown.body]);
    expect(foreign.body).toMatchObject({
      code: C.STORE_STOCK_FORBIDDEN,
      message: expect.stringMatching(/stock/u) as string,
    });
  });

  it("searches none of another business's stock", async () => {
    await stock.asOwnerOf(kit.b());

    const found = await reads.namesOf({ q: 'running' });
    await stock.asOwnerOf(kit.a());

    expect(found).toEqual([]);
  });

  it("reads no other business's stock through its cursor", async () => {
    const { endCursor } = (await reads.list({ limit: '1' })).pageInfo;
    const cursor = endCursor ?? '';
    await stock.asOwnerOf(kit.b());

    const answers = [await reads.list({ after: cursor }), await reads.list({ before: cursor })];
    await stock.asOwnerOf(kit.a());

    expect(cursor).not.toBe('');
    for (const { items, pageInfo } of answers) {
      expect([items, pageInfo.hasNextPage, pageInfo.hasPreviousPage]).toEqual([[], false, false]);
    }
  });

  it('leaves out an archived store and refuses it by name', async () => {
    const [first, second] = kit.a().stores;
    const [row] = await kit.sql<{ status: string }>('SELECT status FROM store WHERE id = $1', [first.id]);
    await stock.asOwnerOf(kit.a(), second);
    await kit.sql(`UPDATE store SET status = 'archived' WHERE id = $1`, [first.id]);

    const [listed, tiles, told] = [await reads.list(), await reads.summary(), await reads.history()];
    const named = await reads.ask(R.list, { storeIds: first.id });
    await kit.sql('UPDATE store SET status = $2 WHERE id = $1', [first.id, row?.status]);
    await stock.asOwnerOf(kit.a());

    expect([listed.items, tiles.onShelf.units, told.items]).toEqual([[], 0, []]);
    expect([named.status, named.body['code']]).toEqual([403, C.STORE_STOCK_FORBIDDEN]);
  });

  it('adds up units and values past what an integer column holds', async () => {
    const [first, second] = kit.a().stores;
    await stock.asOwnerOf(kit.a(), second);
    for (const title of ['One full shelf', 'Another full shelf']) {
      const { variantId } = await counted(title, { price: 1_000_000 });
      await kit.sql('UPDATE stock_level SET "stockOnHand" = $1 WHERE "productVariantId" = $2', [
        STOCK_TOTAL_MAX,
        variantId,
      ]);
    }

    const ofSecond = await reads.summary({ storeIds: second.id });
    const ofFirst = await reads.summary({ storeIds: first.id });
    const whole = await reads.summary();
    await stock.asOwnerOf(kit.a());

    const units = 2 * STOCK_TOTAL_MAX;
    expect(ofSecond.onShelf).toEqual({ units, value: String(units * 1_000_000), unitsWithoutPrice: 0 });
    expect(whole.onShelf.units).toBe(units + ofFirst.onShelf.units);
  });

  it("reads none of the other businesses' items", async () => {
    const [store] = kit.a().stores;
    await kit.sql(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO inventory_item SELECT (jsonb_populate_record(i, jsonb_build_object('id', 900000000000 + n,
        'businessId', 900000000000, 'storeId', 900000000001, 'variantId', 1000000000 + n))).*
        FROM inventory_item i, generate_series(1, ${String(OF_OTHERS)}) n
        WHERE i.id = (SELECT id FROM inventory_item LIMIT 1);
      ANALYZE inventory_item;`);
    const rows = suite.app.get(StockRowsQuery);
    const select = rows.productIdsSelect(
      await dispatching.api().scopeOf(kit.a()),
      { storeIds: [store.id] },
      { limit: 51 },
    );

    const plan = await planOf(kit.sql, select.getQueryAndParameters() as [string, unknown[]]);

    expect(rowsRead(plan, 'inventory_item')).toBeLessThan(100);
  });

  it('reads each of ten thousand own variants once for a page, forward and back', async () => {
    const [store] = kit.a().stores;
    const { variantId } = await counted('One of many', { quantity: 1 });
    await kit.sql(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO inventory_item SELECT (jsonb_populate_record(i, jsonb_build_object('id', 910000000000 + n,
        'variantId', 1100000000 + n))).*
        FROM inventory_item i, generate_series(1, ${String(OWN)}) n WHERE i."variantId" = ${variantId};
      INSERT INTO product_variant SELECT (jsonb_populate_record(v, jsonb_build_object('id', 1100000000 + n,
        'productId', 1100000000 + n))).*
        FROM product_variant v, generate_series(1, ${String(OWN)}) n WHERE v.id = ${variantId};
      INSERT INTO stock_level SELECT (jsonb_populate_record(l, jsonb_build_object('id', 1100000000 + n,
        'productVariantId', 1100000000 + n))).*
        FROM stock_level l, generate_series(1, ${String(OWN)}) n WHERE l."productVariantId" = ${variantId};
      ANALYZE inventory_item;
      ANALYZE product_variant;
      ANALYZE stock_level;`);
    const scope = await dispatching.api().scopeOf(kit.a());
    const windows = [{ limit: 51 }, { limit: 51, before: '0' }];

    for (const window of windows) {
      const select = suite.app.get(StockRowsQuery).productIdsSelect(scope, { storeIds: [store.id] }, window);
      const plan = await planOf(kit.sql, select.getQueryAndParameters() as [string, unknown[]]);
      for (const table of ['inventory_item', 'product_variant', 'stock_level']) {
        expect(rowsRead(plan, table), table).toBeLessThan(OWN + 200);
      }
    }
  });
});

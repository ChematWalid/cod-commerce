import { INVENTORY_ROUTES as R, STOCK_TOTAL_MAX, type StockListPage } from '@cod/shared';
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

describe('the stock list and its tiles', { timeout: TEST_TIMEOUT_MS }, () => {
  const counted = async (title: string, row: object) => {
    const { variantId } = await stock.productOf(title);
    return stock.counted({ variantId, quantity: 0, ...row });
  };
  const everyPage = async (limit: number): Promise<StockListPage[]> => {
    const pages: StockListPage[] = [];
    let cursor: string | null | undefined;
    while (cursor !== null) {
      const page = await reads.list({ limit: String(limit), ...(cursor === undefined ? {} : { cursor }) });
      pages.push(page);
      cursor = page.nextCursor;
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
    const { items: products, nextCursor } = await reads.list();
    const sent = products.find(({ title }) => title === 'At the carrier');

    expect([products.map(({ title }) => title).sort(), nextCursor]).toEqual([EVERY_TITLE, null]);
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
    for (const { text } of answers) expect(text).not.toMatch(/"price"|"previousPrice"|"value"|"unitsWithoutPrice"/u);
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
    expect(whole.status).toBe(403);
    expect(ofOwn.onShelf).toEqual({ units: 0 });
    expect(others.map(({ status }) => status)).toEqual([403, 403, 403]);
  });

  it("answers another business's store as an unknown one, and lists nothing of it", async () => {
    await stock.asOwnerOf(kit.b());

    const own = await reads.list();
    const foreign = await reads.ask(R.list, { storeIds: kit.a().stores[0].id });
    const unknown = await reads.ask(R.list, { storeIds: '9007199254740881' });
    await stock.asOwnerOf(kit.a());

    expect(own.items).toEqual([]);
    expect([foreign.status, foreign.body]).toEqual([403, unknown.body]);
  });

  it("searches none of another business's stock", async () => {
    await stock.asOwnerOf(kit.b());

    const found = await reads.namesOf({ q: 'running' });
    await stock.asOwnerOf(kit.a());

    expect(found).toEqual([]);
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
        FROM (SELECT * FROM inventory_item LIMIT 1) i, generate_series(1, ${String(OF_OTHERS)}) n;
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
});

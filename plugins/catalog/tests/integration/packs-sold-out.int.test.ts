import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { type BusinessFixture, makePack, type PackPlaceFixture, type StoreFixture } from '@cod/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogSuite, type ProductResult, rawId } from './catalog-kit';
import { CatalogReadProbePlugin } from './catalog-read-probe';
import { type PlanNode, SoldOutKit } from './sold-out-kit';

const suite = catalogSuite(1021, {
  plugins: [RbacPlugin, CatalogReadProbePlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const stock = new SoldOutKit(suite);
const COLOURS = [{ name: 'Color', values: ['Red', 'Blue'] }];
const SIZES = [{ name: 'Size', values: ['S', 'M'] }];
const STOPPED = { allowOutOfStockOrders: false };
const MANY_PACKS = 1_000;

const MANY_PACKS_SQL = `
  WITH made AS (
    INSERT INTO product (enabled, "customFieldsType") SELECT true, 'pack' FROM generate_series(1, $6::int) RETURNING id
  ), listed AS (
    INSERT INTO product_channels_channel ("productId", "channelId") SELECT id, $1::int FROM made
  ), packs AS (
    INSERT INTO product_variant ("productId", sku, "trackInventory")
    SELECT id, 'PACK-' || id, 'FALSE' FROM made RETURNING id, "productId"
  ), shelves AS (
    INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
    SELECT packs.id, (SELECT min(id) FROM stock_location), 0, 0 FROM packs
  )
  INSERT INTO catalog_pack_option
    ("businessId", "storeId", "packVariantId", "position", "packProductId", "productId", "variantId", "quantity")
  SELECT $2::bigint, $3::bigint, packs.id, held."position", packs."productId", goods."productId", held."variantId", 1
    FROM packs
    CROSS JOIN (VALUES (0, $4::int, NULL::int), (1, $5::int, $5::int)) held ("position", "goodsId", "variantId")
    JOIN product_variant goods ON goods.id = held."goodsId"`;

const variantIdOf = (product: ProductResult, value?: string): string => {
  const variant = product.variants.find(({ optionValues }) => optionValues[0] === value);
  if (variant === undefined) throw new Error(`no variant ${value ?? 'without options'}`);
  return rawId(variant.id);
};

const query = (sql: string, parameters: readonly unknown[]) => suite.kit.query(sql, parameters);
const aShirt = (title = 'Shirt') => suite.kit.createProduct({ title, optionGroups: COLOURS });
const openTo = (product: ProductResult, quantity = 1): PackPlaceFixture => ({
  variantIds: product.variants.map(({ id }) => rawId(id)),
  quantity,
});
const pinnedTo = (product: ProductResult, value?: string, quantity = 1): PackPlaceFixture => ({
  variantIds: [variantIdOf(product, value)],
  quantity,
});

async function aPackOf(places: readonly PackPlaceFixture[], title = 'Pack', store?: StoreFixture) {
  const pack = await suite.kit.createProduct({ title });
  const { a } = suite.fixtures;
  await makePack(query, { business: a, store: store ?? a.stores[0], packVariantId: variantIdOf(pack) }, places);
  return pack;
}

const soldOutOf = async (product: ProductResult) => (await stock.viewOf(product)).soldOut;
const marksOf = async (product: ProductResult) => (await stock.viewOf(product)).variants.map(({ soldOut }) => soldOut);

describe('packs are sold out with their products (D6714)', () => {
  let shirt: ProductResult;
  let cap: ProductResult;

  beforeEach(async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    shirt = await aShirt();
    cap = await suite.kit.createProduct({ title: 'Cap' });
  });

  it.each([
    ['the pinned product is out', () => [pinnedTo(shirt, 'Red'), openTo(cap)], [0, 5]],
    ['every colour of an open position is out', () => [openTo(shirt), openTo(cap)], [0, 0]],
    ['it needs two and one is left', () => [pinnedTo(shirt, 'Red', 2), openTo(cap)], [1, 5]],
    ['the last red is pinned and no blue is left to pick', () => [pinnedTo(shirt, 'Red'), openTo(shirt)], [1, 0]],
  ])('is sold out when %s', async (_case, places, units) => {
    const pack = await aPackOf(places());
    await stock.count(shirt, ...units);

    expect(await stock.viewOf(pack)).toMatchObject({
      soldOut: true,
      countedFromStock: false,
      variants: [{ soldOut: true }],
    });
  });

  it('is on sale while one colour is left, and only the empty colour is marked', async () => {
    const pack = await aPackOf([openTo(shirt), openTo(cap)]);
    await stock.count(shirt, 0, 1);

    expect(await soldOutOf(pack)).toBe(false);
    expect(await marksOf(shirt)).toEqual([true, false]);
  });

  it('fills an open position from several colours', async () => {
    const pack = await aPackOf([openTo(shirt, 3)]);
    await stock.count(shirt, 1, 2);
    const enough = await soldOutOf(pack);
    await stock.count(shirt, 1, 1);

    expect([enough, await soldOutOf(pack)]).toEqual([false, true]);
  });

  it('marks the one size of a shared option that is out, and the pack once every size is', async () => {
    const pack = await suite.kit.createProduct({ title: 'Sized pack', optionGroups: SIZES });
    const { a } = suite.fixtures;
    for (const [size, colour] of [
      ['S', 'Red'],
      ['M', 'Blue'],
    ] as const) {
      const where = { business: a, store: a.stores[0], packVariantId: variantIdOf(pack, size) };
      await makePack(query, where, [pinnedTo(shirt, colour)]);
    }
    await stock.count(shirt, 0, 1);
    const oneOut = [await soldOutOf(pack), await marksOf(pack)];
    await stock.count(shirt, 0, 0);

    expect(oneOut).toEqual([false, [true, false]]);
    expect([await soldOutOf(pack), await marksOf(pack)]).toEqual([true, [true, true]]);
  });

  it('is never short of an uncounted product, only of one switched off by hand', async () => {
    const pack = await aPackOf([openTo(shirt, 50), openTo(cap)]);
    const uncounted = await soldOutOf(pack);
    await stock.save(cap, { soldOut: true });

    expect([uncounted, await soldOutOf(pack)]).toEqual([false, true]);
  });

  it('is not sold out for a position without any choice: it is not available', async () => {
    const pack = await aPackOf([pinnedTo(cap)]);
    await stock.save(cap, { soldOut: true });
    await query('UPDATE product_variant SET enabled = false WHERE id = $1', [variantIdOf(cap)]);

    expect(await soldOutOf(pack)).toBe(false);
  });

  it('counts a pinned colour the merchant has hidden', async () => {
    const pack = await aPackOf([pinnedTo(shirt, 'Red')]);
    await stock.count(shirt, 0, 5);
    await query('UPDATE product_variant SET "customFieldsIshidden" = true WHERE id = $1', [variantIdOf(shirt, 'Red')]);

    expect(await soldOutOf(pack)).toBe(true);
  });

  it('gives the list, the Sold out tab, the editor and the shop the same answer', async () => {
    const short = await aPackOf([pinnedTo(shirt, 'Red')], 'Short pack');
    const whole = await aPackOf([pinnedTo(shirt, 'Blue')], 'Whole pack');
    await stock.count(shirt, 0, 1);

    const all = new Map((await stock.listOf({ take: 100 })).items.map(({ id, soldOut }) => [id, soldOut]));
    const tab = (await stock.listOf({ tab: 'sold-out', take: 100 })).items.map(({ id }) => id);
    const kept = await stock.publicProducts('keep');
    await stock.save(shirt, STOPPED);
    const [stopped, hidden] = [await stock.publicProducts('keep'), await stock.publicProducts('hide')];

    expect([all.get(short.id), all.get(whole.id)]).toEqual([true, false]);
    expect([tab.includes(short.id), tab.includes(whole.id)]).toEqual([true, false]);
    expect([await soldOutOf(short), await soldOutOf(whole)]).toEqual([true, false]);
    expect(kept.get('Short pack')).toMatchObject({ soldOut: true, orderable: true });
    expect(stopped.get('Short pack')).toMatchObject({ soldOut: true, orderable: false });
    expect(stopped.get('Whole pack')).toMatchObject({ soldOut: false, orderable: true });
    expect([hidden.has('Short pack'), hidden.has('Whole pack')]).toEqual([false, true]);
  });

  it("changes nothing in A's pack through B's stock, settings and options", async () => {
    const { a, b } = suite.fixtures;
    const pack = await aPackOf([openTo(shirt), openTo(cap)]);
    await stock.count(shirt, 1, 0);
    await suite.kit.asOwner(b);
    const foreign = await suite.kit.createProduct({ title: 'Foreign cap' });
    await stock.count(foreign, 0);
    const [ofB, foreignVariant] = [[b.businessId, b.stores[0].id], variantIdOf(foreign)];
    await query(
      `INSERT INTO catalog_product_settings
       SELECT (jsonb_populate_record(mine, jsonb_build_object(
         'id', '1', 'businessId', $1::text, 'storeId', $2::text, 'soldOut', true))).*
         FROM catalog_product_settings mine WHERE mine."productId" = $3 AND mine."businessId" = $4`,
      [...ofB, rawId(cap.id), a.businessId],
    );
    await query(
      `INSERT INTO catalog_pack_option
         ("businessId", "storeId", "packVariantId", "position", "packProductId", "productId", "variantId", "quantity")
       VALUES ($1, $2, $3, 9, $4, $5, $6, 1)`,
      [...ofB, variantIdOf(pack), rawId(pack.id), rawId(foreign.id), foreignVariant],
    );
    const tabOfB = (await stock.listOf({ tab: 'sold-out', take: 100 })).items.map(({ id }) => id);
    await suite.kit.asOwner(a);

    expect(tabOfB).toContain(foreign.id);
    expect(tabOfB).not.toContain(pack.id);
    expect(await soldOutOf(pack)).toBe(false);
  });
});

describe('what the sold-out page reads of packs', () => {
  const rowsOf = (reads: readonly PlanNode[], table: string): number =>
    reads
      .filter((node) => node['Relation Name'] === table)
      .reduce((sum, node) => sum + (node['Actual Rows'] ?? 0) * (node['Actual Loops'] ?? 0), 0);

  async function manyPacksIn(business: BusinessFixture, store: StoreFixture): Promise<void> {
    await suite.kit.asOwner(business, store);
    const [shirt, cap] = [await aShirt(), await suite.kit.createProduct({ title: 'Cap' })];
    await stock.count(shirt, 0, 1);
    await stock.count(cap, 1);
    const { channelId } = await suite.kit.contextOf(store);
    const goods = [variantIdOf(shirt, 'Red'), variantIdOf(cap)];
    await query(MANY_PACKS_SQL, [channelId, business.businessId, store.id, ...goods, MANY_PACKS]);
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('only its own, with 1 000 packs in another store', async () => {
    const { a, b } = suite.fixtures;
    const store = a.stores[1];
    await manyPacksIn(b, b.stores[0]);
    await suite.kit.asOwner(a, store);
    const [shirt, cap] = [await aShirt(), await suite.kit.createProduct({ title: 'Cap' })];
    await stock.count(shirt, 0, 1);
    await stock.count(cap, 1);
    const packs = [];
    for (const title of ['One', 'Two', 'Three']) {
      packs.push(await aPackOf([openTo(shirt), openTo(cap)], title, store));
    }

    const reads = await stock.readsOfSoldOutPage(a, store);

    const ownVariants = shirt.variants.length + cap.variants.length + packs.length;
    const choices = packs.length * (shirt.variants.length + cap.variants.length);
    expect(new Set(reads.map((node) => node['Relation Name']))).toEqual(
      new Set(['product', 'product_variant', 'catalog_pack_option', 'stock_level']),
    );
    expect(reads.filter((node) => node['Node Type'] === 'Seq Scan')).toEqual([]);
    expect(Math.max(...reads.map((node) => node['Actual Loops'] ?? 0))).toBeLessThanOrEqual(ownVariants + choices);
  });

  it('each position once and the stock of a product once per pack, with 1 000 packs of its own', async () => {
    const { b } = suite.fixtures;
    const store = b.stores[1];
    await manyPacksIn(b, store);

    const reads = await stock.readsOfSoldOutPage(b, store);

    const products = MANY_PACKS + 2;
    const countedVariants = 3;
    expect(rowsOf(reads, 'catalog_pack_option')).toBeLessThanOrEqual(2 * products);
    expect(rowsOf(reads, 'stock_level')).toBeLessThanOrEqual(countedVariants * (MANY_PACKS + 1));
  });
});

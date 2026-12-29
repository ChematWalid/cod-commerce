import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { storefrontPackSchema, storefrontProductSchema } from '@cod/shared';
import { type BusinessFixture, makePack, type StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { aCartBody, aVariantOf, cartQuote, convergeDeliveryDefaults } from './cart-quote-kit';
import { type RestAnswer, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(948, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

const SHIRT_PRICE = 71_113;
const CAP_PRICE = 72_227;
const UNITS_LEFT = 83_339;
const SECRET_KEYS =
  /"(listPrice|shareTotal|share|unitsNeeded|unitsLeft|stock\w*|left|available(Stock|Units)|componentPrice)"/i;

describe('what the public storefront says of a pack', () => {
  const made = {} as { pack: string; slug: string; red: string; blue: string; cap: string; foreign: string };
  const storeA = () => suite.fixtures.a.stores[0];
  const quoted = (contents?: readonly { variantId: string; quantity: number }[]) =>
    cartQuote(
      suite,
      aCartBody(made.pack, 1, { lines: [{ variantId: made.pack, quantity: 1, ...(contents && { contents }) }] }),
      storeA().id,
    );
  const productPage = () => suite.kit.store(`/store/product/${made.slug}`, storeA().id);
  const packOf = (variantId: string, storeId = storeA().id) => suite.kit.store(`/store/pack/${variantId}`, storeId);

  async function countStock(variantId: string, units: number): Promise<void> {
    await suite.kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, [variantId]);
    await suite.kit.query('DELETE FROM stock_level WHERE "productVariantId" = $1', [variantId]);
    await suite.kit.query(
      `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
       SELECT $1, min(id), $2, 0 FROM stock_location`,
      [variantId, units],
    );
  }

  async function stopSellingPastStock(variantId: string): Promise<void> {
    const [row] = await suite.kit.query<{ productId: string }>(
      'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
      [variantId],
    );
    await suite.kit.asOwner(suite.fixtures.a, storeA());
    await suite.kit.updateProduct(row?.productId ?? '', { settings: { allowOutOfStockOrders: false } });
  }

  const makeProduct = (business: BusinessFixture, store: StoreFixture, title: string, price?: number) =>
    aVariantOf(suite, business, store, { title, ...(price !== undefined && { price }) });

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    await convergeDeliveryDefaults(suite);
    made.pack = await makeProduct(a, storeA(), 'Summer pack');
    made.red = await makeProduct(a, storeA(), 'Packed shirt', SHIRT_PRICE);
    made.blue = await makeProduct(a, storeA(), 'Packed shirt too', SHIRT_PRICE);
    made.cap = await makeProduct(a, storeA(), 'Packed cap', CAP_PRICE);
    made.foreign = await makeProduct(b, b.stores[0], 'Pack elsewhere');
    await stopSellingPastStock(made.red);
    const query = (sql: string, parameters: readonly unknown[]) => suite.kit.query(sql, parameters);
    await makePack(query, { business: a, store: storeA(), packVariantId: made.pack }, [
      { variantIds: [made.red, made.blue], quantity: 2 },
      { variantIds: [made.cap], quantity: 1 },
    ]);
    const inB = await makeProduct(b, b.stores[0], 'Packed elsewhere');
    await makePack(query, { business: b, store: b.stores[0], packVariantId: made.foreign }, [
      { variantIds: [inB], quantity: 1 },
    ]);
    await countStock(made.red, UNITS_LEFT);
    await countStock(made.blue, 0);
    const [row] = await suite.kit.query<{ slug: string }>(
      `SELECT t.slug FROM product_translation t JOIN product_variant v ON v."productId" = t."baseId" WHERE v.id = $1`,
      [made.pack],
    );
    made.slug = row?.slug ?? '';
  });

  it('names each choice, the units of a pack and what is sold out, on the product page', async () => {
    const answer = await productPage();

    const [sold] = storefrontProductSchema.parse(answer.body).variants;
    expect(sold?.pack?.positions).toMatchObject([
      {
        productName: 'Packed shirt',
        quantity: 2,
        choices: [
          { variantId: made.red, soldOut: false, orderable: true },
          { variantId: made.blue, soldOut: true, orderable: false },
        ],
      },
      { productName: 'Packed cap', quantity: 1, choices: [{ variantId: made.cap }] },
    ]);
  });

  it('answers the same pack by its variant, for a cart line chosen again', async () => {
    const [page, answer] = [await productPage(), await packOf(made.pack)];

    expect(answer.status).toBe(200);
    expect(storefrontPackSchema.parse(answer.body)).toEqual(storefrontProductSchema.parse(page.body).variants[0]?.pack);
  });

  it('never tells how many are left, nor the price or share of a part, in any answer', async () => {
    const answers: RestAnswer[] = [
      await productPage(),
      await packOf(made.pack),
      await quoted(),
      await quoted([
        { variantId: made.red, quantity: 2 },
        { variantId: made.cap, quantity: 1 },
      ]),
    ];

    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    for (const { text } of answers) {
      expect(text).not.toMatch(SECRET_KEYS);
      for (const secret of [SHIRT_PRICE, CAP_PRICE, UNITS_LEFT]) expect(text).not.toContain(String(secret));
    }
  });

  it.each([
    ["another business's pack", () => made.foreign],
    ['a product that is not a pack', () => made.cap],
    ['an unknown variant', () => '2147483000'],
    ['a malformed id', () => '0x1F'],
  ])('answers 404 with an empty body for %s', async (_name, variantId) => {
    expect(await packOf(variantId())).toMatchObject({ status: 404, text: '' });
  });

  it("answers 404 for a pack of the business's other store, and for one that is no longer sold", async () => {
    const elsewhere = await packOf(made.pack, suite.fixtures.a.stores[1].id);
    const [row] = await suite.kit.query<{ productId: string }>(
      'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
      [made.pack],
    );
    await suite.kit.asOwner(suite.fixtures.a, storeA());
    await suite.kit.updateProduct(row?.productId ?? '', { status: 'draft' });
    const draft = await packOf(made.pack);
    await suite.kit.updateProduct(row?.productId ?? '', { status: 'active' });

    expect(elsewhere).toMatchObject({ status: 404, text: '' });
    expect(draft).toMatchObject({ status: 404, text: '' });
  });
});

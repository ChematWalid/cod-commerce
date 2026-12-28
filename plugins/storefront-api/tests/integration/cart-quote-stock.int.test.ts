import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { type PublicQuote, publicQuoteSchema } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { aCartBody, aVariantOf, cartQuote, convergeDeliveryDefaults } from './cart-quote-kit';
import { type RestAnswer, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(946, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

type Owner = 'a' | 'b';

const storeOf = (owner: Owner) => suite.fixtures[owner].stores[0];
const quoted = (body: unknown, owner: Owner = 'a'): Promise<RestAnswer> => cartQuote(suite, body, storeOf(owner).id);
const parsed = (answer: RestAnswer): PublicQuote => publicQuoteSchema.parse(answer.body);
const problemsOf = async (variantId: string, quantity = 1) =>
  parsed(await quoted(aCartBody(variantId, quantity))).lineProblems;

async function count(variantId: string, units: number): Promise<void> {
  await suite.kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, [variantId]);
  await suite.kit.query('DELETE FROM stock_level WHERE "productVariantId" = $1', [variantId]);
  await suite.kit.query(
    `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
     SELECT $1, min(id), $2 + 3, 3 FROM stock_location`,
    [variantId, units],
  );
}

async function settle(variantId: string, settings: Readonly<Record<string, boolean>>, owner: Owner = 'a') {
  await suite.kit.asOwner(suite.fixtures[owner], storeOf(owner));
  const [row] = await suite.kit.query<{ productId: string }>(
    'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
    [variantId],
  );
  await suite.kit.updateProduct(row?.productId ?? '', { settings });
}

const aVariant = (title: string, owner: Owner = 'a') =>
  aVariantOf(suite, suite.fixtures[owner], storeOf(owner), { title });

beforeAll(async () => {
  await convergeDeliveryDefaults(suite);
});

describe("POST /store/cart-quote for what can't be ordered now", () => {
  it('names an uncounted product that is sold out and stopped, and signs again once orders resume', async () => {
    const variantId = await aVariant('Stopped by hand');
    await settle(variantId, { soldOut: true, allowOutOfStockOrders: false });

    const stopped = parsed(await quoted(aCartBody(variantId, 1)));
    await settle(variantId, { allowOutOfStockOrders: true });
    const resumed = parsed(await quoted(aCartBody(variantId, 1)));

    expect(stopped).toMatchObject({
      available: false,
      quoteToken: null,
      expiresAt: null,
      lineProblems: [{ variantId, reason: 'sold-out' }],
    });
    expect(resumed).toMatchObject({ available: true, lineProblems: [] });
    expect(resumed.quoteToken).not.toBeNull();
  });

  it('names a counted variant that is out, or has fewer units than asked, before a wilaya is chosen', async () => {
    const variantId = await aVariant('Counted and stopped');
    await settle(variantId, { allowOutOfStockOrders: false });
    await count(variantId, 2);

    const enough = await problemsOf(variantId, 2);
    const tooFew = await quoted({ lines: [{ variantId, quantity: 3 }] });
    await count(variantId, 0);
    const out = await problemsOf(variantId);

    expect(enough).toEqual([]);
    expect(parsed(tooFew).lineProblems).toEqual([{ variantId, reason: 'too-few-left' }]);
    expect(out).toEqual([{ variantId, reason: 'sold-out' }]);
  });

  it('counts the units over every line of one variant', async () => {
    const variantId = await aVariant('Split over lines');
    await settle(variantId, { allowOutOfStockOrders: false });
    await count(variantId, 3);
    const line = { variantId, quantity: 2 };

    const quote = parsed(await quoted({ lines: [line, line] }));

    expect(quote.lineProblems).toEqual([{ variantId, reason: 'too-few-left' }]);
  });

  it('takes any quantity of a counted product that sells past its stock', async () => {
    const variantId = await aVariant('Sells past its stock');
    await count(variantId, 0);

    expect(await problemsOf(variantId, 5)).toEqual([]);
  });

  it("answers for its own business: the other's stopped product changes nothing and stays unknown", async () => {
    const [mine, theirs] = [await aVariant('Same name'), await aVariant('Same name', 'b')];
    await settle(theirs, { soldOut: true, allowOutOfStockOrders: false }, 'b');

    expect(await problemsOf(mine)).toEqual([]);
    expect(await problemsOf(theirs)).toEqual([{ variantId: theirs, reason: 'not-available' }]);
    expect(parsed(await quoted(aCartBody(theirs, 1), 'b')).lineProblems).toEqual([
      { variantId: theirs, reason: 'sold-out' },
    ]);
  });
});

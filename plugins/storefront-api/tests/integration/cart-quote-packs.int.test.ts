import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { type PublicQuote, publicQuoteSchema } from '@cod/shared';
import { makePack } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { aCartBody, anActiveOffer, aVariantOf, cartQuote, convergeDeliveryDefaults, onVariant } from './cart-quote-kit';
import { type RestAnswer, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(935, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

describe('POST /store/cart-quote for packs', () => {
  const parsed = (answer: RestAnswer): PublicQuote => publicQuoteSchema.parse(answer.body);
  const quoteA = (body: unknown): Promise<RestAnswer> => cartQuote(suite, body, suite.fixtures.a.stores[0].id);
  const packs = {} as { pack: string; plain: string; red: string; blue: string; gone: string; foreign: string };
  const holding = (variantId: string) => [{ variantId, quantity: 1 }];
  const packLine = (picked?: string, quantity = 1) => ({
    variantId: packs.pack,
    quantity,
    ...(picked === undefined ? {} : { contents: holding(picked) }),
  });
  const quoteLines = async (lines: readonly unknown[], extra: Record<string, unknown> = {}) =>
    parsed(await quoteA(aCartBody(packs.pack, 1, { lines, ...extra })));

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    await convergeDeliveryDefaults(suite);
    const store = a.stores[0];
    const variant = (title: string) => aVariantOf(suite, a, store, { title });
    packs.pack = await variant('Quoted pack');
    packs.plain = await variant('Quoted plain');
    packs.red = await variant('Packed red');
    packs.blue = await variant('Packed blue');
    packs.gone = await variant('No longer packed');
    packs.foreign = await aVariantOf(suite, b, b.stores[0], { title: 'Packed elsewhere' });
    const where = { business: a, store, packVariantId: packs.pack };
    await makePack((sql, parameters) => suite.kit.query(sql, parameters), where, [
      { variantIds: [packs.red, packs.blue], quantity: 1 },
    ]);
    for (const [title, variantId] of [
      ['Pack tier', packs.pack],
      ['Plain tier', packs.plain],
    ] as const) {
      await anActiveOffer(suite, a, store, {
        kind: 'quantity',
        title,
        config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 10 }] },
        targets: onVariant(variantId),
      });
    }
  });

  it('a pack without its choice gets no token and says choice-needed', async () => {
    // Act
    const quote = await quoteLines([packLine()]);

    // Assert
    expect(quote).toMatchObject({
      available: false,
      quoteToken: null,
      lineProblems: [{ variantId: packs.pack, reason: 'choice-needed', line: 0 }],
    });
  });

  it.each(['first', 'last'])('the same pack twice, the allowed one %s, gets no token', async (place) => {
    // Arrange
    const lines = [packLine(packs.red), packLine(packs.gone)];

    // Act
    const quote = await quoteLines(place === 'first' ? lines : lines.reverse());

    // Assert
    expect(quote).toMatchObject({
      quoteToken: null,
      lineProblems: [{ variantId: packs.pack, reason: 'pack-changed', line: place === 'first' ? 1 : 0 }],
    });
  });

  it('a basket with packs costs what it cost before, and its tiers count both colours together', async () => {
    // Act
    const twoColours = await quoteLines([packLine(packs.red), packLine(packs.blue)]);
    const plain = await quoteLines([{ variantId: packs.plain, quantity: 2 }]);

    // Assert
    const moneyOf = ({ lines, subtotal, discountTotal, delivery, total, savings }: PublicQuote) => ({
      ...{ subtotal, discountTotal, delivery, total, savings },
      lines: lines.map(({ quantity, originalPrice, unitPrice, totalPrice, discounts }) => ({
        ...{ quantity, originalPrice, unitPrice, totalPrice },
        discounts: discounts.map(({ kind, amount }) => ({ kind, amount })),
      })),
    });
    expect(twoColours.quoteToken).not.toBeNull();
    expect(moneyOf(twoColours)).toEqual(moneyOf(plain));
    expect(twoColours.lines).toEqual([expect.objectContaining({ quantity: 2, unitPrice: 4_410 })]);
  });

  it('a variant of another business in the contents is refused without a word of it', async () => {
    // Act
    const answer = await quoteA(aCartBody(packs.pack, 1, { lines: [packLine(packs.foreign)] }));

    // Assert
    expect(parsed(answer).lineProblems).toEqual([{ variantId: packs.pack, reason: 'pack-changed', line: 0 }]);
    expect(answer.text).not.toContain(`"${packs.foreign}"`);
  });

  it('a body cannot name contents as accepted', async () => {
    // Arrange
    const acceptedContents = [{ variantId: packs.pack, contents: holding(packs.gone) }];

    // Act
    const quote = await quoteLines([{ ...packLine(packs.gone), acceptedContents }], { acceptedContents });

    // Assert
    expect(quote.lineProblems).toEqual([{ variantId: packs.pack, reason: 'pack-changed', line: 0 }]);
  });
});

import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { publicQuoteSchema, storefrontProductSchema } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { aCartBody, cartQuote, convergeDeliveryDefaults, LIST_PRICE } from './cart-quote-kit';
import { storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(439, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const sizes = (...values: string[]) => [{ name: 'Size', values }];

describe('a shop page opened before the options of its product changed', () => {
  const storeId = () => suite.fixtures.a.stores[0].id;
  const pageOf = async (slug: string) => {
    const answer = await suite.kit.store(`/store/product/${slug}`, storeId());
    return storefrontProductSchema.parse(answer.body).variants;
  };
  const quoted = async (variantId: string) =>
    publicQuoteSchema.parse((await cartQuote(suite, aCartBody(variantId, 1), storeId())).body);

  beforeAll(() => convergeDeliveryDefaults(suite));
  beforeEach(() => suite.kit.asOwner(suite.fixtures.a));

  it('still sells the option that became a new one, at the same price', async () => {
    const { id, slug } = await suite.kit.product('Gets sizes', { price: LIST_PRICE });
    const [held] = await pageOf(slug);
    const variantId = held?.id ?? '';

    await suite.kit.updateProduct(id, {
      optionGroups: sizes('S', 'M'),
      becomes: [{ variantId: `T_${variantId}`, optionValues: ['S'] }],
    });

    expect((await pageOf(slug)).find((variant) => variant.id === variantId)).toMatchObject({ price: LIST_PRICE });
    const quote = await quoted(variantId);
    expect(quote).toMatchObject({ available: true, subtotal: LIST_PRICE, lineProblems: [] });
    expect(quote.quoteToken).not.toBeNull();
  });

  it('is told that the option it holds is not available once it was removed', async () => {
    const { id, slug } = await suite.kit.product('Loses a size', { price: LIST_PRICE, optionGroups: sizes('S', 'M') });
    const held = await pageOf(slug);

    await suite.kit.updateProduct(id, { optionGroups: sizes('M') });

    const left = (await pageOf(slug)).map((variant) => variant.id);
    const [gone] = held.filter((variant) => !left.includes(variant.id));
    const variantId = gone?.id ?? '';
    expect([held.length, left.length]).toEqual([2, 1]);
    expect(await quoted(variantId)).toMatchObject({
      ...{ available: false, quoteToken: null },
      lineProblems: [{ variantId, reason: 'not-available' }],
    });
  });
});

import { asOperationContext, PricingService, type QuoteVerification } from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import {
  publicQuoteSchema,
  type QuoteRequestInput,
  type QuoteVerifyFailure,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { aCartBody, ALGIERS_HOME, aVariantOf, cartQuote, convergeDeliveryDefaults } from './cart-quote-kit';
import { storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(946, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const A_PHONE = '+213555000444';

const held = {} as { variant: string; token: string };

/** The cart the token of {@link held} hashes, as an order would submit it (forced to the storefront channel). */
const submittedCart = (): QuoteRequestInput => ({
  channel: 'storefront',
  lines: [{ variantId: held.variant, quantity: 2 }],
  destination: ALGIERS_HOME,
  phone: A_PHONE,
  addons: [],
});

/** The offers' verdict on `token` for the submitted cart, as `store` of `business`. */
async function verdictIn(business: BusinessFixture, store: StoreFixture, token: string, cart = submittedCart()) {
  const ctx = await suite.kit.app
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: store.channelToken });
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  return suite.kit.app.get(PricingService).verifyQuoteForScope(asOperationContext(ctx), scope, token, cart);
}

/** `token` with the first character of its signature changed: six full bits, unlike the padded last one. */
function tampered(token: string): string {
  const at = token.lastIndexOf('.') + 1;
  return `${token.slice(0, at)}${token[at] === 'A' ? 'B' : 'A'}${token.slice(at + 1)}`;
}

const failureOf = (verdict: QuoteVerification): QuoteVerifyFailure | undefined =>
  verdict.ok ? undefined : verdict.reason;

beforeAll(async () => {
  await convergeDeliveryDefaults(suite);
  const { a } = suite.fixtures;
  held.variant = await aVariantOf(suite, a, a.stores[0], { title: 'Token product' });
  const answer = await cartQuote(suite, aCartBody(held.variant, 2, { phone: A_PHONE }), a.stores[0].id);
  const token = publicQuoteSchema.parse(answer.body).quoteToken;
  if (token === null) throw new Error('the cart quote signed no token');
  held.token = token;
});

describe('the cart-quote token (D3303, tenant isolation)', () => {
  it("verifies for the host store's cart", async () => {
    // Act
    const verdict = await verdictIn(suite.fixtures.a, suite.fixtures.a.stores[0], held.token);

    // Assert
    expect(verdict.ok).toBe(true);
  });

  it("fails for the business's other store", async () => {
    // Act
    const verdict = await verdictIn(suite.fixtures.a, suite.fixtures.a.stores[1], held.token);

    // Assert
    expect(failureOf(verdict)).toBe('store_mismatch');
  });

  it('fails for another business', async () => {
    // Act
    const verdict = await verdictIn(suite.fixtures.b, suite.fixtures.b.stores[0], held.token);

    // Assert
    expect(failureOf(verdict)).toBe('business_mismatch');
  });

  it('fails when tampered', async () => {
    // Act
    const verdict = await verdictIn(suite.fixtures.a, suite.fixtures.a.stores[0], tampered(held.token));

    // Assert
    expect(failureOf(verdict)).toBe('bad_signature');
  });

  it('fails for a cart other than the one quoted', async () => {
    // Arrange
    const cart = { ...submittedCart(), lines: [{ variantId: held.variant, quantity: 3 }] };

    // Act
    const verdict = await verdictIn(suite.fixtures.a, suite.fixtures.a.stores[0], held.token, cart);

    // Assert
    expect(failureOf(verdict)).toBe('cart_mismatch');
  });
});

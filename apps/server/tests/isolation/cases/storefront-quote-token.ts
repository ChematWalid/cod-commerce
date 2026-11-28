import type { INestApplicationContext } from '@nestjs/common';
import { asOperationContext, PricingService, type QuoteVerification } from '@cod/plugin-offers';
import { publicQuoteSchema, type QuoteRequestInput, toBusinessId, toStoreId } from '@cod/shared';
import { ChannelService, RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ALGER } from '../delivery-pricing-operations';

/** A store a quote token is checked against: its business, its id and its Vendure channel. */
export interface TokenStore {
  readonly businessId: string;
  readonly storeId: string;
  readonly channelId: number;
}

/** A business of the P3 world as the token rows see it: its two stores and a variant its first store lists. */
export interface TokenBusiness {
  readonly first: TokenStore;
  readonly sibling: TokenStore;
  readonly variantId: string;
}

/** What the token rows need: the booted server, the two businesses, and a signed JSON POST as a store. */
export interface QuoteTokenHarness {
  readonly app: () => INestApplicationContext;
  readonly businesses: () => Readonly<Record<'A' | 'B', TokenBusiness>>;
  readonly signedPost: (path: string, body: unknown, storeId: string) => Promise<{ status: number; body: string }>;
}

/** Synthetic buyer mobile: the token covers it. */
const BUYER_PHONE = '+213555000444';
const QUANTITY = 2;

/** The cart a buyer quoted and an order would submit, forced to the storefront channel as the api forces it. */
const cartOf = (variantId: string): QuoteRequestInput => ({
  channel: 'storefront',
  lines: [{ variantId, quantity: QUANTITY }],
  destination: { provinceCode: ALGER, stopdesk: false },
  phone: BUYER_PHONE,
  addons: [],
});

/** The offers' verdict on `token` for `cart`, checked as `store` in that store's channel. */
async function verdictIn(
  app: INestApplicationContext,
  store: TokenStore,
  token: string,
  cart: QuoteRequestInput,
): Promise<QuoteVerification> {
  const contexts = app.get(RequestContextService);
  const channel = await app.get(ChannelService).findOne(await contexts.create({ apiType: 'admin' }), store.channelId);
  if (channel === undefined) throw new Error(`store ${store.storeId} has no channel`);
  const ctx = asOperationContext(await contexts.create({ apiType: 'admin', channelOrToken: channel }));
  const scope = { businessId: toBusinessId(store.businessId), storeId: toStoreId(store.storeId) };
  return app.get(PricingService).verifyQuoteForScope(ctx, scope, token, cart);
}

const reasonOf = (verdict: QuoteVerification): string => (verdict.ok ? 'ok' : verdict.reason);

/**
 * The token rows of the P3 isolation suite (P3.S3, D3303): the token `POST /store/cart-quote` signs for a store is
 * good for that store only. Checked for the business's sibling store it fails `store_mismatch`, for the other
 * business's store `business_mismatch`, so an order placed on another host can never reuse a price quoted here.
 */
export function describeQuoteTokenIsolation({ app, businesses, signedPost }: QuoteTokenHarness): void {
  describe('the public cart-quote token is good for the store that quoted it only', () => {
    it.each(['A', 'B'] as const)("verifies %s's token for its own store only", async (label) => {
      // Arrange
      const attacker = businesses()[label];
      const victim = businesses()[label === 'A' ? 'B' : 'A'];
      const cart = cartOf(attacker.variantId);
      const body = { lines: cart.lines, destination: cart.destination, phone: cart.phone };
      const answer = await signedPost('/store/cart-quote', body, attacker.first.storeId);
      const token = publicQuoteSchema.parse(JSON.parse(answer.body)).quoteToken ?? '';

      // Act
      const verdicts = {
        own: reasonOf(await verdictIn(app(), attacker.first, token, cart)),
        sibling: reasonOf(await verdictIn(app(), attacker.sibling, token, cart)),
        otherBusiness: reasonOf(await verdictIn(app(), victim.first, token, cart)),
      };

      // Assert
      expect(token).not.toBe('');
      expect(verdicts).toEqual({ own: 'ok', sibling: 'store_mismatch', otherBusiness: 'business_mismatch' });
    });
  });
}

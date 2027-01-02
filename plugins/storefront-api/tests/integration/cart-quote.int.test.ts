import { withoutGenerated } from '@cod/testing';
import {
  BUYER_HISTORY_REGISTRAR,
  type BuyerHistoryRegistrar,
  OFFER_USAGE_REGISTRAR,
  type OfferUsageRegistrar,
} from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { type PublicQuote, publicQuoteSchema, QUOTE_TTL_SECONDS } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aCartBody,
  anActiveOffer,
  aVariantOf,
  CART_QUOTE_PATH,
  cartQuote,
  convergeDeliveryDefaults,
  LIST_PRICE,
  onVariant,
} from './cart-quote-kit';
import { type RestAnswer, storefrontSuite } from './storefront-kit';

const suite = storefrontSuite(945, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
/** A phone the registered history says already ordered, and used every offer once. */
const USED_PHONE = '+213555000222';
/** A phone that never ordered from the store. */
const FRESH_PHONE = '+213555000333';
/** Store B's list price, which never appears in an answer for store A. */
const B_PRICE = 7_777;
/** How far `expiresAt` may sit from now + TTL: the call's own duration and clock rounding. */
const EXPIRY_SLACK_MS = 30_000;
const MAX_LINES = 50;

const held = {} as {
  tier: { variant: string; offer: string };
  coded: string;
  freeDelivery: string;
  private: { variant: string; staff: string; firstOnly: string };
  bVariant: string;
};

const aStore = (): string => suite.fixtures.a.stores[0].id;
const quoteA = (body: unknown): Promise<RestAnswer> => cartQuote(suite, body, aStore());
const parsed = (answer: RestAnswer): PublicQuote => publicQuoteSchema.parse(answer.body);

/**
 * A buyer history and per-buyer usage in which only {@link USED_PHONE} ever ordered (the P3.S4 seams). This test app
 * does not load the order intake, whose `cod_order` source fills both seams on the server (D3416), so the stand-in
 * never meets a second registration.
 */
function registerUsedPhone(): void {
  const { app } = suite.kit;
  app.get<symbol, BuyerHistoryRegistrar>(BUYER_HISTORY_REGISTRAR).register({
    orderCountOf: (_ctx, _scope, buyer) => Promise.resolve(buyer.phone === USED_PHONE ? 3 : 0),
  });
  app.get<symbol, OfferUsageRegistrar>(OFFER_USAGE_REGISTRAR).register({
    perBuyer: (_ctx, _scope, offerIds, buyer) =>
      Promise.resolve(new Map(buyer.phone === USED_PHONE ? offerIds.map((id) => [id, 1] as const) : [])),
  });
}

async function arrangeOffers(): Promise<void> {
  const { a, b } = suite.fixtures;
  const store = a.stores[0];
  const variant = (title: string) => aVariantOf(suite, a, store, { title });
  const tierVariant = await variant('Cart tier');
  const tiers = [
    { quantity: 2, price: 10 },
    { quantity: 3, price: 20 },
  ];
  const tierOffer = await anActiveOffer(suite, a, store, {
    kind: 'quantity',
    title: 'Tiers',
    config: { priceMode: 'percent', tiers },
    targets: onVariant(tierVariant),
  });
  held.tier = { variant: tierVariant, offer: tierOffer };
  held.coded = await variant('Cart coded');
  await anActiveOffer(suite, a, store, {
    kind: 'product_discount',
    method: 'codes',
    title: 'Code ten',
    config: { valueType: 'percent', value: 10, appliesTo: 'targets' },
    targets: onVariant(held.coded),
    codes: ['SAVE10'],
  });
  // Free delivery waives every order of its store, so it lives in A's other store, away from the other offers.
  const other = a.stores[1];
  held.freeDelivery = await aVariantOf(suite, a, other, { title: 'Cart free delivery' });
  await anActiveOffer(suite, a, other, { kind: 'free_delivery', title: 'Free delivery', config: {} });
  await arrangePrivateOffers();
  held.bVariant = await aVariantOf(suite, b, b.stores[0], { title: 'Cart B', price: B_PRICE });
}

/** Offers whose refusal reasons are private: staff-only, first order only, once per buyer (D3313). */
async function arrangePrivateOffers(): Promise<void> {
  const { a } = suite.fixtures;
  const store = a.stores[0];
  const privateVariant = await aVariantOf(suite, a, store, { title: 'Cart private' });
  const discount = { valueType: 'percent', value: 15, appliesTo: 'targets' };
  const base = { kind: 'product_discount', config: discount, targets: onVariant(privateVariant) };
  const staff = await anActiveOffer(suite, a, store, {
    ...base,
    title: 'Staff only',
    eligibility: { channels: ['dashboard'] },
  });
  const firstOnly = await anActiveOffer(suite, a, store, {
    ...base,
    title: 'First order',
    eligibility: { audience: 'first' },
  });
  await anActiveOffer(suite, a, store, { ...base, method: 'codes', title: 'Once', perBuyerLimit: 1, codes: ['ONCE'] });
  const firstCode = { ...base, method: 'codes', title: 'First code', codes: ['FIRSTCODE'] } as const;
  await anActiveOffer(suite, a, store, { ...firstCode, eligibility: { audience: 'first' } });
  held.private = { variant: privateVariant, staff, firstOnly };
}

beforeAll(async () => {
  await convergeDeliveryDefaults(suite);
  registerUsedPhone();
  await arrangeOffers();
});

describe('POST /store/cart-quote prices (D3303)', () => {
  it('applies a reached tier with its nudge, and skips an unreached one', async () => {
    // Act
    const one = parsed(await quoteA(aCartBody(held.tier.variant, 1)));
    const two = parsed(await quoteA(aCartBody(held.tier.variant, 2)));

    // Assert
    expect(one.skipped).toContainEqual({ offerId: held.tier.offer, reason: 'no_tier_reached' });
    expect(two.lines[0]).toMatchObject({ originalPrice: LIST_PRICE, unitPrice: LIST_PRICE * 0.9 });
    expect(two.applied).toContainEqual(expect.objectContaining({ offerId: held.tier.offer }));
    expect(two.nudge).toMatchObject({ offerId: held.tier.offer, units: 1, tierQuantity: 3 });
    expect(two.total).toBe(two.subtotal - two.discountTotal + two.delivery.price);
    expect(two.delivery.resolved).toBe(true);
  });

  it('rejects an unknown code without changing the total, and a valid code lowers it', async () => {
    // Act
    const plain = parsed(await quoteA(aCartBody(held.coded, 1)));
    const unknown = parsed(await quoteA(aCartBody(held.coded, 1, { codes: ['NOPE'] })));
    const valid = parsed(await quoteA(aCartBody(held.coded, 1, { codes: ['SAVE10'] })));

    // Assert
    expect(unknown.rejectedCodes).toEqual([{ code: 'NOPE', reason: 'not_found' }]);
    expect(unknown.total).toBe(plain.total);
    expect(valid.rejectedCodes).toEqual([]);
    expect(valid.total).toBe(plain.total - LIST_PRICE * 0.1);
  });

  it('prices delivery at 0 under a free-delivery offer', async () => {
    // Act
    const answer = parsed(await cartQuote(suite, aCartBody(held.freeDelivery, 1), suite.fixtures.a.stores[1].id));

    // Assert
    expect(answer.delivery).toMatchObject({ resolved: true, freeShipping: true, price: 0 });
    expect(answer.total).toBe(answer.subtotal - answer.discountTotal);
  });

  it('signs a token that expires one quote TTL from now, uncached, with the server clock', async () => {
    // Act
    const answer = await quoteA(aCartBody(held.coded, 1));

    // Assert
    const quote = parsed(answer);
    expect(quote.quoteToken).not.toBeNull();
    const expiresIn = Date.parse(quote.expiresAt ?? '') - Date.now();
    expect(Math.abs(expiresIn - QUOTE_TTL_SECONDS * 1_000)).toBeLessThan(EXPIRY_SLACK_MS);
    expect(answer.cacheControl).toBe('private, no-store');
    expect(Number.isNaN(Date.parse(answer.date ?? ''))).toBe(false);
  });
});

describe('POST /store/cart-quote buyer and staff privacy (D3313, D3317)', () => {
  /** The quote without what is signed per request: the token hashes the phone, and the expiry is the call's own. */
  const unsigned = (quote: PublicQuote) => ({ ...quote, quoteToken: null, expiresAt: null });
  const quoteFor = async (phone: string, codes?: string[]) =>
    parsed(await quoteA(aCartBody(held.private.variant, 1, { phone, ...(codes === undefined ? {} : { codes }) })));

  it.each([
    ['no code', undefined],
    ['a once-per-buyer code', ['ONCE']],
    ['a first-order code', ['FIRSTCODE']],
  ])('prices %s alike for a phone that ordered and a phone that never did', async (_label, codes) => {
    // Act
    const used = await quoteFor(USED_PHONE, codes);
    const fresh = await quoteFor(FRESH_PHONE, codes);

    // Assert
    expect(unsigned(used)).toEqual(unsigned(fresh));
    expect(used.quoteToken).not.toBeNull();
    expect(fresh.quoteToken).not.toBeNull();
  });

  it('applies a first-order offer to a phone that ordered, as to a new one (intake re-prices it)', async () => {
    // Act
    const used = await quoteFor(USED_PHONE);

    // Assert
    expect(used.applied.map((applied) => applied.offerId)).toContain(held.private.firstOnly);
    expect(used.lines[0]?.unitPrice).toBeLessThan(used.lines[0]?.originalPrice ?? 0);
  });

  it('reads a first-order code without a phone as not eligible, naming no audience', async () => {
    // Act
    const answer = await quoteA(aCartBody(held.private.variant, 1, { codes: ['FIRSTCODE'] }));

    // Assert
    expect(parsed(answer).rejectedCodes).toEqual([{ code: 'FIRSTCODE', reason: 'not_eligible' }]);
    expect(answer.text).not.toContain(held.private.firstOnly);
  });

  it('names no staff-only offer, even asked as the dashboard', async () => {
    // Act
    const answer = await quoteA(aCartBody(held.private.variant, 1, { phone: USED_PHONE, channel: 'dashboard' }));

    // Assert
    const quote = parsed(answer);
    expect(answer.text).not.toContain(held.private.staff);
    expect(quote.applied.map((applied) => applied.offerId)).not.toContain(held.private.staff);
  });
});

describe('POST /store/cart-quote across stores and refusals', () => {
  it("answers another store's variant unavailable, without a token or its price", async () => {
    // Act
    const answer = await quoteA(aCartBody(held.bVariant, 1));

    // Assert
    expect(parsed(answer)).toMatchObject({ available: false, quoteToken: null, expiresAt: null });
    expect(parsed(answer).lineProblems).toEqual([{ variantId: held.bVariant, reason: 'not-available' }]);
    expect(withoutGenerated(answer.text)).not.toContain(String(B_PRICE));
  });

  it.each([
    ['an unreadable phone', { phone: '12' }],
    [
      '51 lines',
      { lines: Array.from({ length: MAX_LINES + 1 }, (_, index) => ({ variantId: String(index + 1), quantity: 1 })) },
    ],
  ])('refuses %s with 400 and only the shared code', async (_label, extra) => {
    // Act
    const answer = await quoteA(aCartBody(held.coded, 1, extra));

    // Assert
    expect(answer).toMatchObject({ status: 400, body: { code: 'pricing.invalid-request' } });
    expect(answer.cacheControl).toBe('private, no-store');
  });

  it('answers an unsigned call with an empty 404', async () => {
    // Act
    const answer = await suite.kit.store(CART_QUOTE_PATH, undefined, {
      method: 'POST',
      body: aCartBody(held.coded, 1),
    });

    // Assert
    expect(answer).toMatchObject({ status: 404, text: '' });
  });
});

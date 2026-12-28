import { describe, expect, it } from 'vitest';
import { PUBLIC_QUOTE_OPTIONS, STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import type { OfferRecord } from '../../domain/offer-record';
import { anActiveOffer, scopeA } from '../support/offer-records';
import { aRequest, PRODUCT_1_TARGET, setUpPricing } from '../support/pricing-service';

/** A phone the registered history says ordered three times and used every per-buyer limited offer once. */
const RETURNING_PHONE = '+213555000222';
const RETURNING_ORDER_COUNT = 3;
const TEN_PERCENT = { valueType: 'percent', value: 10, appliesTo: 'targets' };
/** Variant 11 at 4,900 less 10 %. */
const DISCOUNTED_UNIT_PRICE = 4_410;

const aTenPercentOffer = (overrides: Partial<OfferRecord>) =>
  anActiveOffer({ kind: 'product_discount', config: TEN_PERCENT, targets: PRODUCT_1_TARGET, ...overrides });

/** The pricing service in a world where {@link RETURNING_PHONE} already ordered, counting each history read. */
function aReturningBuyerWorld(...offers: OfferRecord[]) {
  const world = setUpPricing();
  world.seed(scopeA, ...offers);
  const reads = { orderCounts: 0, usages: 0 };
  world.buyers.register({
    orderCountOf: () => {
      reads.orderCounts += 1;
      return Promise.resolve(RETURNING_ORDER_COUNT);
    },
  });
  world.usage.register({
    perBuyer: (_ctx, _scope, offerIds) => {
      reads.usages += 1;
      return Promise.resolve(new Map(offerIds.map((id) => [id, 1] as const)));
    },
  });
  return { ...world, reads, ctx: world.stores.contextOf(scopeA) };
}

describe('PricingService.quoteForScope with the public options (D3317)', () => {
  it('prices a first-order offer for a returning phone as for a new buyer, without reading its history', async () => {
    // Arrange
    const firstOnly = aTenPercentOffer({ eligibility: { ...anActiveOffer().eligibility, audience: 'first' } });
    const { service, ctx, reads } = aReturningBuyerWorld(firstOnly);
    const request = aRequest(1, { phone: RETURNING_PHONE });

    // Act
    const quote = await service.quoteForScope(ctx, scopeA, request, PUBLIC_QUOTE_OPTIONS);

    // Assert
    expect(quote.lines[0]?.unitPrice).toBe(DISCOUNTED_UNIT_PRICE);
    expect(quote.applied.map((applied) => applied.offerId)).toEqual([firstOnly.id]);
    expect(reads).toEqual({ orderCounts: 0, usages: 0 });
  });

  it('reads the history and skips the same offer with the default checkout options', async () => {
    // Arrange
    const firstOnly = aTenPercentOffer({ eligibility: { ...anActiveOffer().eligibility, audience: 'first' } });
    const { service, ctx, reads } = aReturningBuyerWorld(firstOnly);

    // Act
    const quote = await service.quoteForScope(
      ctx,
      scopeA,
      aRequest(1, { phone: RETURNING_PHONE }),
      STAFF_QUOTE_OPTIONS,
    );

    // Assert
    expect(quote.skipped).toContainEqual({ offerId: firstOnly.id, reason: 'audience' });
    expect(reads.orderCounts).toBe(1);
  });

  it('counts no earlier use of a per-buyer limited offer, without reading usage', async () => {
    // Arrange
    const once = aTenPercentOffer({ perBuyerLimit: 1 });
    const { service, ctx, reads } = aReturningBuyerWorld(once);
    const request = aRequest(1, { phone: RETURNING_PHONE });

    // Act
    const quote = await service.quoteForScope(ctx, scopeA, request, PUBLIC_QUOTE_OPTIONS);

    // Assert
    expect(quote.applied.map((applied) => applied.offerId)).toEqual([once.id]);
    expect(reads.usages).toBe(0);
  });

  it('never applies a returning-buyer offer, and still needs a phone for buyer offers', async () => {
    // Arrange
    const returning = aTenPercentOffer({ eligibility: { ...anActiveOffer().eligibility, audience: 'returning' } });
    const once = aTenPercentOffer({ perBuyerLimit: 1 });
    const { service, ctx } = aReturningBuyerWorld(returning, once);

    // Act
    const withPhone = await service.quoteForScope(
      ctx,
      scopeA,
      aRequest(1, { phone: RETURNING_PHONE }),
      PUBLIC_QUOTE_OPTIONS,
    );
    const withoutPhone = await service.quoteForScope(ctx, scopeA, aRequest(1), PUBLIC_QUOTE_OPTIONS);

    // Assert
    expect(withPhone.skipped).toContainEqual({ offerId: returning.id, reason: 'audience' });
    expect(withoutPhone.skipped).toContainEqual({ offerId: once.id, reason: 'per_buyer_limit' });
    expect(withoutPhone.applied).toEqual([]);
  });
});

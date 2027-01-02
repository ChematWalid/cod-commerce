import type { AgreedDelivery, QuoteRequestInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { NOTHING_HELD } from '../../domain/kept-lines';
import { UNRESOLVED_SHIPPING } from '../../domain/snapshot';
import { anActiveOffer, scopeA } from '../support/offer-records';
import { aRequest, PRODUCT_1_TARGET, setUpPricing } from '../support/pricing-service';

const UNIT_PRICE = 4_900;
const AGREED_500: AgreedDelivery = { price: 500, isTyped: false };
const AGREED_FREE: AgreedDelivery = { price: 0, isTyped: false };
const TYPED_FREE: AgreedDelivery = { price: 0, isTyped: true };
const FROM_TWO = { threshold: { type: 'pieces', min: 2 } };

function setUpNoPrice() {
  const pricing = setUpPricing();
  const reprice = (
    [current, next]: readonly [QuoteRequestInput, QuoteRequestInput],
    agreedDelivery: { current: AgreedDelivery | null; next: AgreedDelivery | null },
    offerIds: string[] = [],
  ) =>
    pricing.service.repriceOrder(pricing.stores.contextOf(scopeA), {
      ...{ current, next, agreedDelivery, storedTotal: UNIT_PRICE + 500, orderUsage: { offerIds, codes: [] } },
    });
  return { ...pricing, reprice };
}
const same = (agreed: AgreedDelivery) => ({ current: agreed, next: agreed });

describe('PricingService.repriceOrder: an address with no delivery price today', () => {
  it('keeps the price agreed, whatever the goods become', async () => {
    const { reprice } = setUpNoPrice();

    const result = await reprice([aRequest(1), aRequest(2)], same(AGREED_500));

    expect(result).toMatchObject({
      hasDeliveryPrice: true,
      drift: 0,
      delta: UNIT_PRICE,
      after: { total: 2 * UNIT_PRICE + 500, delivery: { price: 500 } },
    });
  });

  it('has no price for an address nothing was agreed for', async () => {
    const { reprice } = setUpNoPrice();

    const result = await reprice([aRequest(1), aRequest(1)], { current: AGREED_500, next: null });

    expect(result).toMatchObject({ hasDeliveryPrice: false, drift: 0, after: { delivery: { resolved: false } } });
  });

  it('asks the fee table first', async () => {
    const { reprice, shipping } = setUpNoPrice();
    shipping.register({ quote: () => Promise.resolve({ ...UNRESOLVED_SHIPPING, resolved: true, baseFee: 800 }) });

    const result = await reprice([aRequest(1), aRequest(1)], same(AGREED_500));

    expect(result).toMatchObject({ hasDeliveryPrice: true, drift: 300, after: { total: UNIT_PRICE + 800 } });
  });

  it('starts an offer of free delivery on the price agreed', async () => {
    const { reprice, seed } = setUpNoPrice();
    const offer = anActiveOffer({ kind: 'free_delivery', config: FROM_TWO, targets: [] });
    seed(scopeA, offer);

    const result = await reprice([aRequest(1), aRequest(2)], same(AGREED_500));

    expect(result).toMatchObject({
      hasDeliveryPrice: true,
      after: { total: 2 * UNIT_PRICE, applied: [{ offerId: offer.id, amount: 500 }] },
    });
  });

  it('keeps a free delivery that was agreed once its offer is over', async () => {
    const { reprice } = setUpNoPrice();

    const result = await reprice([aRequest(2), aRequest(1)], same(AGREED_FREE));

    expect(result).toMatchObject({ hasDeliveryPrice: true, after: { total: UNIT_PRICE } });
  });

  describe.each([
    ['a free delivery offer', { kind: 'free_delivery', config: FROM_TWO, targets: [] }],
    [
      'a quantity tier',
      {
        kind: 'quantity',
        config: { priceMode: 'percent', tiers: [{ quantity: 2, price: 0, freeDelivery: true }] },
        targets: PRODUCT_1_TARGET,
      },
    ],
  ])('made free by %s', (_what, draft) => {
    it('stays free and keeps the use of the offer while the offer holds', async () => {
      const { reprice, seed } = setUpNoPrice();
      const offer = anActiveOffer({ ...draft, totalUsageLimit: 1 });
      seed(scopeA, { ...offer, usageCount: 1 });

      const result = await reprice([aRequest(2), aRequest(3)], same(AGREED_FREE), [offer.id]);

      expect(result).toMatchObject({
        hasDeliveryPrice: true,
        after: { total: 3 * UNIT_PRICE },
        orderFields: { appliedOffers: [{ offerId: offer.id }] },
      });
    });

    it('has no price once the change ends it, unless staff typed one', async () => {
      const { reprice, seed } = setUpNoPrice();
      const offer = anActiveOffer(draft);
      seed(scopeA, offer);

      const ended = await reprice([aRequest(2), aRequest(1)], same(AGREED_FREE), [offer.id]);
      const typed = await reprice([aRequest(2), aRequest(1)], { current: AGREED_FREE, next: TYPED_FREE }, [offer.id]);

      expect([ended, typed]).toMatchObject([{ hasDeliveryPrice: false }, { hasDeliveryPrice: true }]);
    });
  });
});

describe('PricingService.repriceOrder: free delivery reached with a product no longer sold', () => {
  const SHIRT = { variantId: '99', quantity: 1 };
  const CAP = { variantId: '12', quantity: 1 };
  const AGREED_SHIRT = { ...SHIRT, productId: '5', agreedPrice: 3_000, contents: null };
  const FROM_5000 = { kind: 'free_delivery', config: { threshold: { type: 'amount', min: 5_000 } }, targets: [] };

  const setUp = (offSale: 'disabled' | 'deleted') => {
    const pricing = setUpPricing();
    if (offSale === 'disabled') pricing.liveVariants.existing.add(SHIRT.variantId);
    const offer = anActiveOffer(FROM_5000);
    pricing.seed(scopeA, offer);
    const reprice = (current: (typeof SHIRT)[], next: (typeof SHIRT)[], agreed: AgreedDelivery, offerIds: string[]) =>
      pricing.service.repriceOrder(pricing.stores.contextOf(scopeA), {
        ...{ current: aRequest(1, { lines: current }), next: aRequest(1, { lines: next }), storedTotal: 6_000 },
        ...{ orderUsage: { offerIds, codes: [] }, agreedDelivery: same(agreed) },
        held: { ...NOTHING_HELD, own: [AGREED_SHIRT] },
      });
    return { offer, reprice };
  };

  it.each(['disabled', 'deleted'] as const)('has no price once the other product leaves (%s)', async (offSale) => {
    const { offer, reprice } = setUp(offSale);

    const ended = await reprice([SHIRT, CAP], [SHIRT], AGREED_FREE, [offer.id]);

    expect(ended).toMatchObject({ available: true, hasDeliveryPrice: false, drift: null });
  });

  it.each(['disabled', 'deleted'] as const)('has no price once it is taken out itself (%s)', async (offSale) => {
    const { offer, reprice } = setUp(offSale);

    const ended = await reprice([SHIRT, CAP], [CAP], AGREED_FREE, [offer.id]);

    expect(ended).toMatchObject({ available: true, hasDeliveryPrice: false, drift: null });
  });

  it.each(['disabled', 'deleted'] as const)('is free once the edit reaches it (%s)', async (offSale) => {
    const { offer, reprice } = setUp(offSale);

    const reached = await reprice([SHIRT], [SHIRT, CAP], AGREED_500, []);

    expect(reached).toMatchObject({
      ...{ available: true, hasDeliveryPrice: true, drift: null },
      after: { total: 6_000, applied: [{ offerId: offer.id, amount: 500 }] },
    });
  });
});

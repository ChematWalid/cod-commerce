import { describe, expect, it } from 'vitest';
import { PUBLIC_QUOTE_OPTIONS, STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import { scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';

const SOLD_OUT = { variantId: '11', reason: 'sold-out' } as const;

describe("PricingService: what can't be ordered now", () => {
  it("names the line in a buyer's quote, which then carries no token", async () => {
    const { service, stores, stockProblems, stockAsked } = setUpPricing();
    stockProblems.push(SOLD_OUT);

    const quote = await service.quoteForScope(stores.contextOf(scopeA), scopeA, aRequest(2), PUBLIC_QUOTE_OPTIONS);

    expect(quote).toMatchObject({ available: false, quoteToken: null, expiresAt: null, lineProblems: [SOLD_OUT] });
    expect(quote.lines.map(({ variantId }) => variantId)).toEqual(['11']);
    expect(stockAsked).toEqual([[scopeA, [['11', 2]]]]);
  });

  it('names a variant that is gone beside one that is sold out', async () => {
    const { service, stores, stockProblems } = setUpPricing();
    stockProblems.push(SOLD_OUT);
    const lines = ['99', '11'].map((variantId) => ({ variantId, quantity: 1 }));

    const quote = await service.quoteForScope(
      stores.contextOf(scopeA),
      scopeA,
      aRequest(1, { lines }),
      PUBLIC_QUOTE_OPTIONS,
    );

    expect(quote.lineProblems).toEqual([{ variantId: '99', reason: 'not-available' }, SOLD_OUT]);
  });

  it("signs a buyer's quote when every line can be ordered", async () => {
    const { service, stores } = setUpPricing();

    const quote = await service.quoteForScope(stores.contextOf(scopeA), scopeA, aRequest(), PUBLIC_QUOTE_OPTIONS);

    expect(quote).toMatchObject({ available: true, lineProblems: [] });
    expect(quote.quoteToken).not.toBeNull();
  });

  it("never asks for a staff quote or an order's change", async () => {
    const { service, stores, stockProblems, stockAsked } = setUpPricing();
    stockProblems.push(SOLD_OUT);
    const ctx = stores.contextOf(scopeA);
    const change = {
      current: aRequest(1),
      next: aRequest(2),
      orderUsage: { offerIds: [], codes: [] },
      storedTotal: 4_900,
    };

    const quote = await service.quoteForScope(ctx, scopeA, aRequest(), STAFF_QUOTE_OPTIONS);
    const repriced = await service.repriceOrderForScope(ctx, scopeA, change);

    expect(quote.available).toBe(true);
    expect(repriced.available).toBe(true);
    expect(stockAsked).toEqual([]);
  });
});

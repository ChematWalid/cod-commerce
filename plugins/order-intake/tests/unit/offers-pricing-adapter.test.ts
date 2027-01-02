import type { PricingService, QuotePayload } from '@cod/plugin-offers';
import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { OtelIntakeFlowMeter } from '../../infrastructure/intake-flow.signals';
import { aQuote } from '../support/intake-fixtures';
import { OffersIntakePricing } from '../../infrastructure/offers-pricing.adapter';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };

/** A signed payload with a tier-priced cart line, a gift line and two add-ons (one riding with a cart variant). */
const PAYLOAD: QuotePayload = {
  v: 1,
  kid: 'k1',
  b: SCOPE.businessId,
  s: SCOPE.storeId,
  h: 'hash',
  p: 1,
  bh: 1,
  exp: 1_800_000_000,
  t: 8_300,
  sh: 500,
  l: [
    { variantId: '7', qty: 2, unitPrice: 3_000, originalPrice: 3_500, offerIds: ['61'] },
    { variantId: '8', qty: 1, unitPrice: 0, originalPrice: 1_200, offerIds: ['62'], g: '62' },
  ],
  d: [],
  o: [
    { offerId: '61', amount: 1_000 },
    { offerId: '62', amount: 1_200, code: 'GIFT' },
    { offerId: '63', amount: 300 },
    { offerId: '64', amount: 0 },
  ],
  a: [
    { offerId: '63', variantId: '9', qty: 1, unitPrice: 900, parentVariantId: '7' },
    { offerId: '64', variantId: '10', qty: 1, unitPrice: 900, parentVariantId: null },
  ],
  n: 'nonce',
};

/** The adapter over a pricing service whose signer accepts every token with {@link PAYLOAD}. */
function adapter(): OffersIntakePricing {
  const pricing = { verifyQuoteSignature: () => ({ ok: true, payload: PAYLOAD, historyPriced: true }) };
  return new OffersIntakePricing(pricing as unknown as PricingService, new OtelIntakeFlowMeter());
}

describe('what a quote asks of stock', () => {
  it.each([
    ['read', 'checked', 'refused'],
    ['assume_new_buyer', 'checked', undefined],
    ['capture', 'ignored', undefined],
    ['staff', 'ignored', 'all'],
    ['staff_order', 'ignored', 'refused'],
    ['release_hold', 'ignored', 'refused'],
  ] as const)('a %s quote has stock %s and tells of %s pack lines', async (mode, stockCheck, packLines) => {
    const quoteForScope = vi.fn(() => Promise.resolve(aQuote()));
    const pricing = new OffersIntakePricing({ quoteForScope } as unknown as PricingService, new OtelIntakeFlowMeter());

    await pricing.quote(asOperationContext({}), SCOPE, { lines: [] } as never, mode);

    expect(quoteForScope).toHaveBeenCalledWith(
      expect.anything(),
      SCOPE,
      { lines: [] },
      expect.objectContaining({ stockCheck, ...(packLines && { packLines }) }),
    );
  });
});

describe('the token check count (issue 552)', () => {
  it.each([
    ['ok', { ok: true, payload: PAYLOAD, historyPriced: true, delivery: 'resolved' }],
    ['bad_signature', { ok: false, reason: 'bad_signature' }],
  ])('counts a verified submit as %s and answers the same verdict', async (result, verification) => {
    // Arrange
    const flow = new OtelIntakeFlowMeter();
    const checked = vi.spyOn(flow, 'tokenChecked').mockImplementation(() => undefined);
    const pricing = { verifyQuoteForScope: () => Promise.resolve(verification) } as unknown as PricingService;
    const check = { scope: SCOPE, token: 't', request: { lines: [] } as never };

    // Act
    const verdict = await new OffersIntakePricing(pricing, flow).verify(asOperationContext({}), check);

    // Assert
    expect(verdict.ok).toBe(verification.ok);
    expect(checked.mock.calls).toEqual([[result]]);
  });
});

describe('the verified token as intake reads it (#353)', () => {
  it('keeps each cart line list price and the offer that gifted a gift line', () => {
    // Act
    const verdict = adapter().verifySignature({ scope: SCOPE, token: 't', request: { lines: [] } as never });

    // Assert
    if (!verdict.ok) throw new Error('the token was refused');
    expect(verdict.token.lines).toEqual([
      { variantId: '7', quantity: 2, unitPrice: 3_000, originalPrice: 3_500, offerIds: ['61'] },
      { variantId: '8', quantity: 1, unitPrice: 0, originalPrice: 1_200, offerIds: ['62'], giftOfferId: '62' },
    ]);
  });

  it('keeps each add-on offer and the cart variant it rides with', () => {
    // Act
    const verdict = adapter().verifySignature({ scope: SCOPE, token: 't', request: { lines: [] } as never });

    // Assert
    if (!verdict.ok) throw new Error('the token was refused');
    expect(verdict.token.addons).toEqual([
      { variantId: '9', quantity: 1, unitPrice: 900, offerIds: ['63'], addon: { offerId: '63', parentVariantId: '7' } },
      {
        variantId: '10',
        quantity: 1,
        unitPrice: 900,
        offerIds: ['64'],
        addon: { offerId: '64', parentVariantId: null },
      },
    ]);
  });
});

describe('the offers of a verified token', () => {
  it('keep what each of them took off, and its code', () => {
    const verdict = adapter().verifySignature({ scope: SCOPE, token: 't', request: { lines: [] } as never });

    expect(verdict.ok && verdict.token.applied).toEqual(PAYLOAD.o);
  });
});

describe('what a fresh quote asks of the engine', () => {
  const contents = [{ variantId: '31', quantity: 1 }];
  const request = {
    lines: [
      { variantId: '90', quantity: 1, contents },
      { variantId: '7', quantity: 1 },
    ],
  } as never;

  it.each([
    ['release_hold', [{ variantId: '90', contents }]],
    ['staff', undefined],
    ['read', undefined],
    ['assume_new_buyer', undefined],
    ['capture', undefined],
  ] as const)(
    '%s takes over what is in a pack only for an order its buyer already sent (D6716)',
    async (mode, kept) => {
      // Arrange
      const quoteForScope = vi.fn().mockResolvedValue({});
      const pricing = { quoteForScope } as unknown as PricingService;

      // Act
      await new OffersIntakePricing(pricing, new OtelIntakeFlowMeter()).quote(
        asOperationContext({}),
        SCOPE,
        request,
        mode,
      );

      // Assert
      const options = quoteForScope.mock.calls[0]?.[3] as { acceptedContents?: unknown; buyerHistory?: string };
      expect(options.acceptedContents).toEqual(kept);
      expect(options.buyerHistory === 'assume_new_buyer').toBe(['assume_new_buyer', 'capture'].includes(mode));
    },
  );
});

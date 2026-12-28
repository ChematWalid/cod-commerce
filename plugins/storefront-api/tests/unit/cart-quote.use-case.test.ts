import { type PricingService, PUBLIC_QUOTE_OPTIONS, type ScopedQuoteOptions } from '@cod/plugin-offers';
import {
  DomainError,
  PRICING_ERROR_CODES,
  type Quote,
  type QuoteRequestInput,
  type StorefrontCartQuoteBody,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CartQuoteUseCase } from '../../application/cart-quote.use-case';
import type { CartPricingPort } from '../../domain/ports/cart-pricing.port';
import type { OperationContext } from '../../domain/ports/operation-context';
import {
  QuoteRequestInvalidError,
  QuoteStoreUnavailableError,
  QuoteTotalTooLargeError,
} from '../../domain/quote-errors';
import type { CartQuoteOutcome } from '../../domain/ports/storefront-signals.port';
import type { StoreScope } from '../../domain/store-scope';
import { OffersCartPricingAdapter } from '../../infrastructure/offers-cart-pricing.adapter';
import { FakeStorefrontStores, STORE_A, STORE_B } from '../fakes/fake-storefront';

const VARIANT_ID = '7';
const A_PHONE = '+213555000111';

const A_QUOTE: Quote = {
  currency: 'DZD',
  lines: [],
  discounts: [],
  subtotal: 4_900,
  discountTotal: 0,
  delivery: { resolved: true, fee: 800, overweightFee: 0, waived: false, price: 800, freeShipping: false, speed: null },
  total: 5_700,
  savings: 0,
  nudge: null,
  applied: [],
  skipped: [
    { offerId: '9001', reason: 'channel' },
    { offerId: '9002', reason: 'no_tier_reached' },
  ],
  rejectedCodes: [{ code: 'ONCE', reason: 'per_buyer_limit' }],
  rejectedAddons: [],
  suggestions: [],
  quoteToken: 'v1.token',
  expiresAt: '2026-11-28T10:15:00.000Z',
  available: true,
  orderPricingMode: 'quote',
  unavailableVariantIds: [],
  packProblems: [],
};

/** Records every body the use case passes on, with the scope it names. */
class RecordingPricing implements CartPricingPort {
  readonly calls: { scope: StoreScope; body: StorefrontCartQuoteBody }[] = [];

  quote(_ctx: OperationContext, scope: StoreScope, body: StorefrontCartQuoteBody): Promise<Quote> {
    this.calls.push({ scope, body });
    return Promise.resolve(A_QUOTE);
  }
}

function aUseCase() {
  const stores = new FakeStorefrontStores().add(STORE_A).add(STORE_B);
  const pricing = new RecordingPricing();
  const outcomes: CartQuoteOutcome[] = [];
  const signals = { cartQuote: (outcome: CartQuoteOutcome) => void outcomes.push(outcome) };
  const useCase = new CartQuoteUseCase({ stores, pricing, signals });
  return { useCase, pricing, outcomes, ctx: stores.contextOf(STORE_A) };
}

const aBody = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  lines: [{ variantId: VARIANT_ID, quantity: 2 }],
  destination: { provinceCode: '16', stopdesk: false },
  phone: A_PHONE,
  codes: ['SAVE'],
  ...extra,
});

describe('CartQuoteUseCase (D3303, D3313)', () => {
  it('counts a quoted cart and a refused body by outcome', async () => {
    // Arrange
    const { useCase, outcomes, ctx } = aUseCase();

    // Act
    await useCase.quote(ctx, aBody());
    await expect(useCase.quote(ctx, {})).rejects.toThrow(QuoteRequestInvalidError);

    // Assert
    expect(outcomes).toEqual(['quoted', 'refused']);
  });

  it("prices for the context's store and never passes on a client channel, add-ons, store or price", async () => {
    // Arrange
    const { useCase, pricing, ctx } = aUseCase();
    const forged = {
      channel: 'dashboard',
      addons: [{ offerId: '1399999999999999999', variantId: '8', quantity: 1 }],
      storeId: STORE_B.storeId,
      businessId: STORE_B.businessId,
      waive: true,
      lines: [{ variantId: VARIANT_ID, quantity: 2, productId: '99', unitPrice: 1 }],
    };

    // Act
    await useCase.quote(ctx, aBody(forged));

    // Assert
    expect(pricing.calls).toHaveLength(1);
    expect(pricing.calls[0]?.scope).toEqual(STORE_A);
    expect(pricing.calls[0]?.body).toEqual({
      lines: [{ variantId: VARIANT_ID, quantity: 2 }],
      destination: { provinceCode: '16', stopdesk: false },
      phone: A_PHONE,
      codes: ['SAVE'],
    });
  });

  it('answers the public projection of the quote', async () => {
    // Arrange
    const { useCase, ctx } = aUseCase();

    // Act
    const answer = await useCase.quote(ctx, aBody());

    // Assert
    expect(answer.skipped).toEqual([{ offerId: '9002', reason: 'no_tier_reached' }]);
    expect(answer.rejectedCodes).toEqual([{ code: 'ONCE', reason: 'not_eligible' }]);
    expect(answer).toMatchObject({ total: A_QUOTE.total, quoteToken: A_QUOTE.quoteToken });
  });

  it.each([
    ['no body', undefined],
    ['an unreadable phone', aBody({ phone: '12' })],
    ['no lines', aBody({ lines: [] })],
    [
      '51 lines',
      aBody({ lines: Array.from({ length: 51 }, (_, index) => ({ variantId: String(index + 1), quantity: 1 })) }),
    ],
  ])('refuses %s with the shared pricing code and never asks the port', async (_label, raw) => {
    // Arrange
    const { useCase, pricing, ctx } = aUseCase();

    // Act
    const refusal = useCase.quote(ctx, raw);

    // Assert
    await expect(refusal).rejects.toEqual(new QuoteRequestInvalidError(PRICING_ERROR_CODES.INVALID_REQUEST));
    expect(pricing.calls).toEqual([]);
  });
});

/** An offers error as the engine throws it: a domain error with a pricing code. */
class EngineError extends DomainError {
  constructor(readonly code: string) {
    super('engine refusal');
  }
}

/** What the stand-in records of each call: the request and the options it was asked with. */
interface RecordedRequests {
  readonly service: PricingService;
  readonly requests: QuoteRequestInput[];
  readonly options: (ScopedQuoteOptions | undefined)[];
}

/** A pricing service stand-in that records the request and options it is asked, or fails with `failure`. */
function recordingService(failure?: Error): RecordedRequests {
  const requests: QuoteRequestInput[] = [];
  const options: (ScopedQuoteOptions | undefined)[] = [];
  const service = {
    quoteForScope: (_ctx: unknown, _scope: unknown, request: QuoteRequestInput, asked?: ScopedQuoteOptions) => {
      requests.push(request);
      options.push(asked);
      return failure === undefined ? Promise.resolve(A_QUOTE) : Promise.reject(failure);
    },
  } as unknown as PricingService;
  return { service, requests, options };
}

const aParsedBody = (): StorefrontCartQuoteBody => ({
  lines: [{ variantId: VARIANT_ID, quantity: 2 }],
  destination: { provinceCode: '16', stopdesk: true },
  phone: A_PHONE,
  codes: ['SAVE'],
});

describe('OffersCartPricingAdapter (D3303)', () => {
  it('asks the engine as the storefront channel with no add-ons, field by field', async () => {
    // Arrange
    const { service, requests } = recordingService();
    const body = { ...aParsedBody(), channel: 'dashboard', storeId: STORE_B.storeId } as StorefrontCartQuoteBody;
    const ctx = new FakeStorefrontStores().add(STORE_A).contextOf(STORE_A);

    // Act
    const quote = await new OffersCartPricingAdapter(service).quote(ctx, STORE_A, body);

    // Assert
    expect(quote).toBe(A_QUOTE);
    expect(requests).toEqual([{ ...aParsedBody(), channel: 'storefront', addons: [] }]);
  });

  it('asks with the public options, so no phone history prices the quote (D3317)', async () => {
    // Arrange
    const { service, options } = recordingService();
    const ctx = new FakeStorefrontStores().add(STORE_A).contextOf(STORE_A);

    // Act
    await new OffersCartPricingAdapter(service).quote(ctx, STORE_A, aParsedBody());

    // Assert
    expect(options).toEqual([PUBLIC_QUOTE_OPTIONS]);
    expect(options[0]?.buyerHistory).toBe('assume_new_buyer');
  });

  it('names no destination, phone or code the body does not name', async () => {
    // Arrange
    const { service, requests } = recordingService();
    const ctx = new FakeStorefrontStores().add(STORE_A).contextOf(STORE_A);

    // Act
    await new OffersCartPricingAdapter(service).quote(ctx, STORE_A, { lines: aParsedBody().lines });

    // Assert
    expect(requests).toEqual([{ channel: 'storefront', lines: aParsedBody().lines, addons: [] }]);
  });

  it.each([
    [PRICING_ERROR_CODES.INVALID_REQUEST, new QuoteRequestInvalidError(PRICING_ERROR_CODES.INVALID_REQUEST)],
    [PRICING_ERROR_CODES.TOTAL_TOO_LARGE, new QuoteTotalTooLargeError()],
    [PRICING_ERROR_CODES.NO_ACTIVE_STORE, new QuoteStoreUnavailableError()],
  ])('translates the engine error %s into its storefront error', async (code, expected) => {
    // Arrange
    const { service } = recordingService(new EngineError(code));
    const ctx = new FakeStorefrontStores().add(STORE_A).contextOf(STORE_A);

    // Act
    const quoting = new OffersCartPricingAdapter(service).quote(ctx, STORE_A, aParsedBody());

    // Assert
    await expect(quoting).rejects.toEqual(expected);
    await expect(quoting).rejects.toBeInstanceOf(expected.constructor);
  });

  it('rethrows any other failure as it is', async () => {
    // Arrange
    const failure = new Error('database down');
    const { service } = recordingService(failure);
    const ctx = new FakeStorefrontStores().add(STORE_A).contextOf(STORE_A);

    // Act
    const quoting = new OffersCartPricingAdapter(service).quote(ctx, STORE_A, aParsedBody());

    // Assert
    await expect(quoting).rejects.toBe(failure);
  });
});

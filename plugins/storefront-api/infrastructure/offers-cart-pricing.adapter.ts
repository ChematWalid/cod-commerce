import { asOperationContext as asOffersContext, PricingService, PUBLIC_QUOTE_OPTIONS } from '@cod/plugin-offers';
import {
  DomainError,
  PRICING_ERROR_CODES,
  type Quote,
  quoteLineOf,
  type QuoteRequestInput,
  type StorefrontCartQuoteBody,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CartPricingPort } from '../domain/ports/cart-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context';
import { QuoteRequestInvalidError, QuoteStoreUnavailableError, QuoteTotalTooLargeError } from '../domain/quote-errors';
import type { StoreScope } from '../domain/store-scope';

/** The storefront error each offers error code becomes (D3303): `api/` maps storefront-api errors only. */
const ERROR_OF_CODE: Readonly<Record<string, () => Error>> = {
  [PRICING_ERROR_CODES.INVALID_REQUEST]: () => new QuoteRequestInvalidError(PRICING_ERROR_CODES.INVALID_REQUEST),
  [PRICING_ERROR_CODES.TOTAL_TOO_LARGE]: () => new QuoteTotalTooLargeError(),
  [PRICING_ERROR_CODES.NO_ACTIVE_STORE]: () => new QuoteStoreUnavailableError(),
};

/** `error` as a storefront-api quote error when the engine threw a known pricing refusal, else as it is. */
function translated(error: unknown): unknown {
  if (!(error instanceof DomainError)) return error;
  return ERROR_OF_CODE[error.code]?.() ?? error;
}

/**
 * The engine request of a parsed body, built field by field so nothing else the body held reaches the engine: always
 * the storefront channel (a client `dashboard` would unlock staff-only offers) and no add-ons (D3303).
 */
export function pricingRequestOf(body: StorefrontCartQuoteBody): QuoteRequestInput {
  return {
    channel: 'storefront',
    lines: body.lines.map(quoteLineOf),
    ...(body.destination === undefined ? {} : { destination: body.destination }),
    ...(body.phone === undefined ? {} : { phone: body.phone }),
    ...(body.codes === undefined ? {} : { codes: [...body.codes] }),
    addons: [],
  };
}

/**
 * {@link CartPricingPort} over the offers' `PricingService.quoteForScope` (D3303) with the public options (D3317): the
 * phone is priced as a new buyer's, without reading its order history, so the answer is the same for every phone.
 */
@Injectable()
export class OffersCartPricingAdapter implements CartPricingPort {
  constructor(private readonly pricing: PricingService) {}

  async quote(ctx: OperationContext, scope: StoreScope, body: StorefrontCartQuoteBody): Promise<Quote> {
    try {
      const request = pricingRequestOf(body);
      return await this.pricing.quoteForScope(asOffersContext(ctx), scope, request, {
        ...PUBLIC_QUOTE_OPTIONS,
        packLines: 'all',
      });
    } catch (error: unknown) {
      throw translated(error);
    }
  }
}

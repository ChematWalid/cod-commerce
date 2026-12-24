import { type PublicQuote, storefrontCartQuoteBodySchema, toPublicQuote } from '@cod/shared';
import type { CartPricingPort } from '../domain/ports/cart-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StorefrontSignalsPort } from '../domain/ports/storefront-signals.port';
import type { StorefrontStorePort } from '../domain/ports/storefront-store.port';
import { QuoteRequestInvalidError, QuoteStoreUnavailableError, QuoteTotalTooLargeError } from '../domain/quote-errors';
import { parsedQuoteBody } from './quote-body';

const REFUSALS = [QuoteRequestInvalidError, QuoteStoreUnavailableError, QuoteTotalTooLargeError];

/** What the cart quote reads through. */
export interface CartQuotePorts {
  readonly stores: StorefrontStorePort;
  readonly pricing: CartPricingPort;
  readonly signals: Pick<StorefrontSignalsPort, 'cartQuote'>;
}

/**
 * `POST /store/cart-quote` (D3303, D3313): the signed quote of a buyer's cart for the signed store. It prices nothing
 * itself: the store comes from the context, never the body; a client channel, add-ons, store or price are stripped by
 * the contract; the answer is the public projection, which hides buyer- and staff-specific reasons.
 */
export class CartQuoteUseCase {
  constructor(private readonly ports: CartQuotePorts) {}

  /** The public quote of `raw` for the context's store; a refused body throws `QuoteRequestInvalidError`. */
  async quote(ctx: OperationContext, raw: unknown): Promise<PublicQuote> {
    const { scope } = this.ports.stores.storeOf(ctx);
    try {
      const body = parsedQuoteBody(storefrontCartQuoteBodySchema, raw);
      const quote = await this.ports.pricing.quote(ctx, scope, body);
      this.ports.signals.cartQuote(quote.available ? 'quoted' : 'unavailable');
      return toPublicQuote(quote);
    } catch (error: unknown) {
      this.ports.signals.cartQuote(REFUSALS.some((refusal) => error instanceof refusal) ? 'refused' : 'error');
      throw error;
    }
  }
}

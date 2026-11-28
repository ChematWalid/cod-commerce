import { type PublicQuote, storefrontCartQuoteBodySchema } from '@cod/shared';
import type { CartPricingPort } from '../domain/ports/cart-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { StorefrontStorePort } from '../domain/ports/storefront-store.port';
import { toPublicQuote } from '../domain/public-quote';
import { parsedQuoteBody } from './quote-body';

/** What the cart quote reads through. */
export interface CartQuotePorts {
  readonly stores: StorefrontStorePort;
  readonly pricing: CartPricingPort;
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
    const body = parsedQuoteBody(storefrontCartQuoteBodySchema, raw);
    return toPublicQuote(await this.ports.pricing.quote(ctx, scope, body));
  }
}

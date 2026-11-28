import type { Quote, StorefrontCartQuoteBody } from '@cod/shared';
import type { StoreScope } from '../store-scope';
import type { OperationContext } from './operation-context';

/**
 * The store's cart quote (D3303): the offers engine's quote of a parsed cart-quote body in the signed store `scope`,
 * signed with a quote token. The adapter asks as the storefront channel with no add-ons, whatever the body held,
 * prices the phone as a new buyer's without reading its history (D3317), and throws only storefront-api quote errors.
 */
export interface CartPricingPort {
  quote(ctx: OperationContext, scope: StoreScope, body: StorefrontCartQuoteBody): Promise<Quote>;
}

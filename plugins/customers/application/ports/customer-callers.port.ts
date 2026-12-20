import type { CustomerCaller } from '../../domain/customer-reach';

/** The injection token of {@link CustomerCallersPort}. */
export const CUSTOMER_CALLERS: unique symbol = Symbol('CustomerCallersPort');

/** Who a request is for the customers plugin: its business and where its roles grant the customers keys (D4703). */
export interface CustomerCallersPort {
  /** The caller of `ctx`, the request's Vendure `RequestContext` (opaque here: `application/` may not import Vendure). */
  of(ctx: unknown): Promise<CustomerCaller>;
}

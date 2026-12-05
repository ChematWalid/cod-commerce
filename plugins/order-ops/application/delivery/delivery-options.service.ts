import type { OrderShippingQuote, OrderShippingQuoteQuery, TenantScope, Town, WilayaCode } from '@cod/shared';
import { OrderNotFoundError } from '../../domain/errors';
import type { ActionOrderReader } from '../../domain/ports/order-actions.port';
import { type ActionCaller, callerOrderOf } from '../action-caller';
import type { OrderEditProjection } from '../edit/ports';

/** One parcel line a delivery is priced for. */
export interface ParcelItem {
  readonly productId: string;
  readonly quantity: number;
}

/** A store's delivery prices (P3.S1's quote, D3125): never waived here, an offer's free delivery is the engine's. */
export interface DeliveryQuotes {
  quote(
    scope: TenantScope,
    storeId: string,
    request: OrderShippingQuoteQuery & { readonly items: readonly ParcelItem[] },
  ): Promise<OrderShippingQuote>;
}

/** The communes of a wilaya where a store offers stop-desk pickup (geo's reference data narrowed by the store). */
export interface StopdeskDirectory {
  stopdesksOf(storeId: string, provinceCode: WilayaCode): Promise<readonly Town[]>;
}

/** What the delivery options read through. */
export interface DeliveryOptionsPorts {
  readonly orders: ActionOrderReader;
  readonly projection: Pick<OrderEditProjection, 'find'>;
  readonly quotes: DeliveryQuotes;
  readonly desks: StopdeskDirectory;
}

/** The order form's delivery options (P4.S3 Task 6): a place's price for an order's parcel, and the stop desks. */
export class DeliveryOptionsService {
  constructor(private readonly ports: DeliveryOptionsPorts) {}

  /**
   * The delivery price of the caller's order `id` to `query`'s place, for the order's own items.
   *
   * @throws {OrderNotFoundError} for an order outside the caller's reach.
   */
  async shippingQuote(caller: ActionCaller, id: string, query: OrderShippingQuoteQuery): Promise<OrderShippingQuote> {
    const reached = await callerOrderOf(this.ports.orders, caller, id);
    const order = await this.ports.projection.find(caller.scope, reached.id);
    if (order === null) throw new OrderNotFoundError();
    // shortcut: a line whose product was deleted (no productId) weighs nothing, fine until weights are per variant.
    const items = order.items.flatMap(({ productId, quantity }) =>
      productId === null ? [] : [{ productId, quantity }],
    );
    return this.ports.quotes.quote(caller.scope, order.storeId, { ...query, items });
  }

  /** The stop-desk communes of `provinceCode` the store `storeId` offers. */
  stopdesks(storeId: string, provinceCode: WilayaCode): Promise<readonly Town[]> {
    return this.ports.desks.stopdesksOf(storeId, provinceCode);
  }
}

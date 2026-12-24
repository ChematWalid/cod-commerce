import type { ParcelInput } from '@cod/shared';
import { DELIVERY_TYPES, ORDER_SOURCE } from './constants';

/** One order as `POST stores/orders/` wants it (API-SOURCE.md). */
export interface MaystroOrder {
  readonly wilaya: number;
  readonly commune: number;
  readonly destination_text: string;
  readonly customer_name: string;
  readonly customer_phone: string;
  readonly product_price: number;
  readonly delivery_type: number;
  readonly express: boolean;
  readonly note_to_driver?: string;
  readonly products: readonly MaystroOrderLine[];
  readonly source: number;
  readonly external_order_id: string;
}

/** One product of an order, by the carrier's own id. */
export interface MaystroOrderLine {
  readonly product_id: string;
  readonly quantity: number;
  readonly logistical_description: string;
}

/** Where an order goes, in the carrier's own numbers. */
export interface OrderPlace {
  readonly wilaya: number;
  readonly commune: number;
  readonly communeName: string;
}

/** The items by variant: one on two lines of the order is one product to the carrier. */
export function variantsOf(items: ParcelInput['items']): ParcelInput['items'] {
  const merged = new Map<string, ParcelInput['items'][number]>();
  for (const item of items) {
    const quantity = item.quantity + (merged.get(item.variantId)?.quantity ?? 0);
    merged.set(item.variantId, { ...item, quantity });
  }
  return [...merged.values()];
}

/** The order to send. `product_price` is the whole amount to collect, the delivery included. */
export const payloadOf = (
  { reference, recipient, collect, deliveryType, note }: ParcelInput,
  { wilaya, commune, communeName }: OrderPlace,
  products: readonly MaystroOrderLine[],
): MaystroOrder => ({
  wilaya,
  commune,
  destination_text: recipient.address ?? communeName,
  customer_name: recipient.name,
  customer_phone: recipient.phoneE164,
  product_price: collect,
  delivery_type: DELIVERY_TYPES[deliveryType],
  express: false,
  ...(note === '' ? {} : { note_to_driver: note }),
  products,
  source: ORDER_SOURCE,
  external_order_id: reference,
});

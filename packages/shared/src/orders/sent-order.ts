import type { ShippingPriceSource } from '../order-edit/edit';
import type { PackedUnits } from '../pricing/pack-contents';

export interface SentPackedUnits extends PackedUnits {
  readonly productId: string;
  readonly listPrice: number;
}

export interface SentOrderItem {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalPrice: number;
  readonly offerIds: readonly string[];
  readonly kind: 'cart' | 'gift' | 'addon' | null;
  readonly originalUnitPrice: number | null;
  readonly giftOfferId: string | null;
  readonly addonOfferId: string | null;
  readonly parentVariantId: string | null;
  readonly contents: readonly SentPackedUnits[] | null;
}

export interface SentManualDiscount {
  readonly amount: number;
  readonly actorId: number;
}

/** What an order held when its parcel was sent, in goods, prices and destination: nothing of the buyer. */
export interface SentOrder {
  readonly items: readonly SentOrderItem[];
  readonly quoteDiscounts: string | null;
  readonly manualDiscounts: readonly SentManualDiscount[];
  readonly discountTotal: number;
  readonly hasDiscount: boolean;
  readonly shipping: number;
  readonly shippingPriceSource: ShippingPriceSource | null;
  readonly total: number;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
}

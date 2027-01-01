import type { OrderChannel } from '@cod/shared';

export interface AddonIdentity {
  readonly offerId: string;
  readonly parentVariantId: string | null;
}

export interface QuotedLine {
  readonly variantId: string;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly giftOfferId?: string;
  readonly addon?: AddonIdentity;
}

export interface QuotedDiscount {
  readonly offerId: string;
  readonly amount: number;
  readonly code?: string;
}

export interface OrderRecipient {
  readonly name: string;
  readonly phoneE164: string;
  readonly provinceCode: string;
  readonly townOns: string;
  readonly address?: string;
}

export interface OrderBuildRequest {
  readonly customerId: string;
  readonly recipient: OrderRecipient;
  readonly note?: string;
  readonly shipping: number;
  readonly discounts: readonly QuotedDiscount[];
  readonly total: number;
  readonly channel: OrderChannel;
}

export type ProductIdsByVariant = Readonly<Record<string, string>>;

export interface BuiltOrder {
  readonly orderId: string;
  readonly totalWithTax: number;
  readonly productIds: ProductIdsByVariant;
  readonly productNames: readonly string[];
}

import type { AgreedDeliveries, AgreedDelivery } from '@cod/shared';
import type { ShippingQuoteResult } from './snapshot';

export const NO_AGREED_DELIVERY: AgreedDeliveries = { current: null, next: null };

export const shippingAgreed = (today: ShippingQuoteResult, agreed: AgreedDelivery | null): ShippingQuoteResult =>
  today.resolved || agreed === null
    ? today
    : { resolved: true, baseFee: agreed.price, overweightFee: 0, speed: null, isFeeUnknown: agreed.price === 0 };

interface DeliveryOfCart {
  readonly isPriced: boolean;
  readonly isFeeUnknown: boolean;
  readonly isWaived: boolean;
}

export function hasDeliveryPrice(
  before: DeliveryOfCart,
  after: DeliveryOfCart,
  agreed: AgreedDelivery | null,
): boolean {
  const endsFreeDelivery = before.isWaived && !after.isWaived;
  if (after.isFeeUnknown && endsFreeDelivery && agreed?.isTyped !== true) return false;
  return after.isPriced;
}

import type { AgreedDeliveries } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../constants';
import type { EditBuyer } from './buyer';
import type { ManualAdjustment } from './manual-adjustment';

interface EditedDelivery {
  readonly before: EditBuyer;
  readonly after: EditBuyer;
  readonly charged: number;
  readonly stored: ManualAdjustment;
  readonly next: ManualAdjustment;
}

const isSamePlace = (before: EditBuyer, after: EditBuyer): boolean =>
  before.wilayaCode === after.wilayaCode &&
  before.communeOns === after.communeOns &&
  before.deliveryType === after.deliveryType;

export function agreedDeliveriesOf({ before, after, charged, stored, next }: EditedDelivery): AgreedDeliveries {
  const current = { price: charged, isTyped: stored.shippingOverride !== null };
  if (!isSamePlace(before, after)) return { current, next: null };
  if (next.shippingOverride !== null) return { current, next: { price: next.shippingOverride, isTyped: true } };
  return { current, next: current.isTyped ? null : current };
}

export const unpricedDeliveryCodeOf = (before: EditBuyer, after: EditBuyer): string =>
  isSamePlace(before, after) ? C.EDIT_DELIVERY_UNPRICED : C.DELIVERY_UNAVAILABLE;

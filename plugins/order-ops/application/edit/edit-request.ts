import type { AgreedDeliveries, AgreedGoods, OrderEditInput } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { agreedDeliveriesOf } from '../../domain/edit/agreed-delivery';
import { agreedGoodsOf } from '../../domain/edit/agreed-goods';
import { buyerOf } from '../../domain/edit/buyer';
import { type EditCart, editedCartOf, quantitiesOf, storedCartOf } from '../../domain/edit/cart';
import { changedFieldsOf, EDIT_FIELDS, type EditSnapshot } from '../../domain/edit/edit-diff';
import { editReachOf } from '../../domain/edit/edit-rules';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import type { ManualAdjustment } from '../../domain/edit/manual-adjustment';
import type { ActionCaller } from '../action-caller';
import type { EditDraft } from './edit-draft';
import type { EditableOrder, LinkedOrder, LockedOrder, MergedGoods } from './ports';

export interface EditPricingCaller extends ActionCaller {
  readonly discountStoreIds: readonly string[];
}

export interface OrderEditCaller extends EditPricingCaller {
  readonly itemStoreIds: readonly string[];
  readonly detailStoreIds: readonly string[];
}

export interface LoadedOrder {
  readonly order: EditableOrder;
  readonly locked: LockedOrder;
  readonly discount: number;
  readonly linked: readonly LinkedOrder[];
  readonly merged: MergedGoods;
}

export interface RequestedEdit {
  readonly draft: Omit<EditDraft, 'after' | 'preview' | 'priced'>;
  readonly wanted: EditSnapshot;
  readonly cart: EditCart;
  readonly edited: EditCart;
  readonly storedAdjustment: ManualAdjustment;
  readonly held: AgreedGoods;
  readonly agreedDelivery: AgreedDeliveries;
}

interface Adjustments {
  readonly stored: ManualAdjustment;
  readonly next: ManualAdjustment;
}

function adjustmentsOf(
  caller: EditPricingCaller,
  { order, locked, discount }: LoadedOrder,
  input: OrderEditInput,
): Adjustments {
  const storedManual = order.shippingPriceSource === 'manual';
  const nextManual = (input.shippingPriceSource ?? order.shippingPriceSource) === 'manual';
  const touchesShipping = input.shippingPriceSource !== undefined && (nextManual || storedManual);
  if (touchesShipping && !caller.discountStoreIds.includes(order.storeId)) {
    throw new OrderEditRefusedError(C.DISCOUNT_PERMISSION_REQUIRED);
  }
  return {
    stored: { discount, shippingOverride: storedManual ? locked.quotedShipping : null },
    next: { discount, shippingOverride: nextManual ? (input.shippingPrice ?? locked.quotedShipping) : null },
  };
}

export function requestedEditOf(caller: EditPricingCaller, loaded: LoadedOrder, input: OrderEditInput): RequestedEdit {
  const { order, locked } = loaded;
  const { stored: storedAdjustment, next: adjustment } = adjustmentsOf(caller, loaded, input);
  const stored = storedCartOf(order.items);
  const sent = editedCartOf(stored, input);
  const before: EditSnapshot = {
    total: order.total,
    shipping: locked.quotedShipping,
    shippingSource: order.shippingPriceSource,
    quantities: quantitiesOf(stored),
    cart: stored,
    buyer: order.buyer,
  };
  const asked: EditSnapshot = {
    ...before,
    shipping: adjustment.shippingOverride ?? before.shipping,
    shippingSource: adjustment.shippingOverride === null ? 'quote' : 'manual',
    quantities: quantitiesOf(sent),
    cart: sent,
    buyer: input.client === undefined ? order.buyer : buyerOf(input.client),
  };
  const requested = changedFieldsOf(before, asked);
  const edited = requested.includes(EDIT_FIELDS.items) ? sent : stored;
  const reach = editReachOf(order, locked.hasLiveFulfilment);
  return {
    draft: { order, input, locked, reach, before, requested, adjustment },
    wanted: { ...asked, cart: edited },
    cart: stored,
    edited,
    storedAdjustment,
    held: agreedGoodsOf(order.items, loaded.merged.items),
    agreedDelivery: agreedDeliveriesOf({
      ...{ before: order.buyer, after: asked.buyer, charged: locked.quotedShipping },
      ...{ stored: storedAdjustment, next: adjustment },
    }),
  };
}

export function assertPermitted(caller: OrderEditCaller, { draft: { order, requested } }: RequestedEdit): void {
  const storesFor = (field: string) => (field === EDIT_FIELDS.items ? caller.itemStoreIds : caller.detailStoreIds);
  if (requested.some((field) => !storesFor(field).includes(order.storeId))) {
    throw new OrderEditRefusedError(C.EDIT_PERMISSION_REQUIRED);
  }
}

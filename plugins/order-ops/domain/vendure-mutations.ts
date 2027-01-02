import { ORDER_OPS_ERROR_CODES as C } from './constants';

export const REFUSED_VENDURE_MUTATIONS = {
  cancelOrder: C.VENDURE_CANCEL_REFUSED,
  transitionOrderToState: C.VENDURE_ORDER_CHANGE_REFUSED,
  modifyOrder: C.VENDURE_ORDER_CHANGE_REFUSED,
  setOrderCustomer: C.VENDURE_ORDER_CHANGE_REFUSED,
  setOrderCustomFields: C.VENDURE_ORDER_CHANGE_REFUSED,
  createDraftOrder: C.VENDURE_DRAFT_REFUSED,
  addItemToDraftOrder: C.VENDURE_DRAFT_REFUSED,
  adjustDraftOrderLine: C.VENDURE_DRAFT_REFUSED,
  removeDraftOrderLine: C.VENDURE_DRAFT_REFUSED,
  setCustomerForDraftOrder: C.VENDURE_DRAFT_REFUSED,
  setDraftOrderShippingAddress: C.VENDURE_DRAFT_REFUSED,
  setDraftOrderBillingAddress: C.VENDURE_DRAFT_REFUSED,
  unsetDraftOrderShippingAddress: C.VENDURE_DRAFT_REFUSED,
  unsetDraftOrderBillingAddress: C.VENDURE_DRAFT_REFUSED,
  setDraftOrderCustomFields: C.VENDURE_DRAFT_REFUSED,
  applyCouponCodeToDraftOrder: C.VENDURE_DRAFT_REFUSED,
  removeCouponCodeFromDraftOrder: C.VENDURE_DRAFT_REFUSED,
  setDraftOrderShippingMethod: C.VENDURE_DRAFT_REFUSED,
  addManualPaymentToOrder: C.VENDURE_PAYMENT_REFUSED,
  settlePayment: C.VENDURE_PAYMENT_REFUSED,
  cancelPayment: C.VENDURE_PAYMENT_REFUSED,
  transitionPaymentToState: C.VENDURE_PAYMENT_REFUSED,
  refundOrder: C.VENDURE_PAYMENT_REFUSED,
  settleRefund: C.VENDURE_PAYMENT_REFUSED,
  addFulfillmentToOrder: C.VENDURE_FULFILMENT_REFUSED,
  transitionFulfillmentToState: C.VENDURE_FULFILMENT_REFUSED,
  importProducts: C.VENDURE_IMPORT_REFUSED,
  createStockLocation: C.VENDURE_STOCK_LOCATION_REFUSED,
  deleteStockLocation: C.VENDURE_STOCK_LOCATION_REFUSED,
  deleteStockLocations: C.VENDURE_STOCK_LOCATION_REFUSED,
  assignStockLocationsToChannel: C.VENDURE_STOCK_LOCATION_REFUSED,
  removeStockLocationsFromChannel: C.VENDURE_STOCK_LOCATION_REFUSED,
  deleteProduct: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
  deleteProducts: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
  deleteProductVariant: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
  deleteProductVariants: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
  removeProductsFromChannel: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
  removeProductVariantsFromChannel: C.VENDURE_PRODUCT_REMOVAL_REFUSED,
} as const satisfies Readonly<Record<string, string>>;

export const CHANNELS_DELETED_BY: Readonly<Record<string, string>> = { deleteChannel: 'id', deleteChannels: 'ids' };

export type FieldValues = Readonly<Record<string, unknown>>;

export type HarmlessValues = Readonly<Record<string, readonly unknown[]>>;

export interface GuardedFields {
  readonly fields: readonly string[];
  readonly harmless?: 'as-stored' | HarmlessValues;
}

const COUNTING_FIELDS = ['trackInventory', 'outOfStockThreshold'];
const VARIANT_STOCK_FIELDS = [...COUNTING_FIELDS, 'useGlobalOutOfStockThreshold', 'stockOnHand', 'stockLevels'];
const CHANGES_NOTHING_ON_A_NEW_VARIANT = {
  trackInventory: ['INHERIT', 'FALSE'],
  outOfStockThreshold: [0],
  useGlobalOutOfStockThreshold: [true],
  stockOnHand: [0],
  stockLevels: [[]],
};
const CHANGES_NOTHING_ON_A_NEW_CHANNEL = { trackInventory: [false], outOfStockThreshold: [0] };

export const GUARDED_VENDURE_FIELDS: Readonly<Record<string, GuardedFields>> = {
  createProductVariants: { fields: VARIANT_STOCK_FIELDS, harmless: CHANGES_NOTHING_ON_A_NEW_VARIANT },
  updateProductVariant: { fields: VARIANT_STOCK_FIELDS },
  updateProductVariants: { fields: VARIANT_STOCK_FIELDS },
  createChannel: { fields: COUNTING_FIELDS, harmless: CHANGES_NOTHING_ON_A_NEW_CHANNEL },
  updateChannel: { fields: COUNTING_FIELDS },
  updateGlobalSettings: { fields: COUNTING_FIELDS, harmless: 'as-stored' },
};

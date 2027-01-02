import { REFUSED_VENDURE_MUTATIONS } from '@cod/plugin-order-ops';
import type { SweptOperation } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

type Refused = keyof typeof REFUSED_VENDURE_MUTATIONS;

const NO_ARGUMENTS = 'arguments: []';
const BUYER = 'firstName: "S", lastName: "S", emailAddress: "sweep@example.test"';
const PLACE = 'input: { streetLine1: "S", countryCode: "DZ" }';
const LINE = 'orderLineId: "1", quantity: 1';
const LOCATION_ON_CHANNEL = 'input: { stockLocationIds: ["1"], channelId: "1" }';

const ARGUMENTS: Readonly<Record<Refused, string>> = {
  cancelOrder: 'input: { orderId: $id }',
  transitionOrderToState: 'id: $id, state: "Cancelled"',
  modifyOrder: 'input: { orderId: $id, dryRun: false }',
  setOrderCustomer: 'input: { orderId: $id, customerId: "1" }',
  setOrderCustomFields: 'input: { id: $id }',
  createDraftOrder: '',
  addItemToDraftOrder: 'orderId: $id, input: { productVariantId: "1", quantity: 1 }',
  adjustDraftOrderLine: `orderId: $id, input: { ${LINE} }`,
  removeDraftOrderLine: 'orderId: $id, orderLineId: "1"',
  setCustomerForDraftOrder: `orderId: $id, input: { ${BUYER} }`,
  setDraftOrderShippingAddress: `orderId: $id, ${PLACE}`,
  setDraftOrderBillingAddress: `orderId: $id, ${PLACE}`,
  unsetDraftOrderShippingAddress: 'orderId: $id',
  unsetDraftOrderBillingAddress: 'orderId: $id',
  setDraftOrderCustomFields: 'orderId: $id, input: { id: $id }',
  applyCouponCodeToDraftOrder: 'orderId: $id, couponCode: "SWEEP"',
  removeCouponCodeFromDraftOrder: 'orderId: $id, couponCode: "SWEEP"',
  setDraftOrderShippingMethod: 'orderId: $id, shippingMethodId: "1"',
  addManualPaymentToOrder: 'input: { orderId: $id, method: "cash", metadata: {} }',
  settlePayment: 'id: "1"',
  cancelPayment: 'id: "1"',
  transitionPaymentToState: 'id: "1", state: "Cancelled"',
  refundOrder: 'input: { paymentId: "1", amount: 1 }',
  settleRefund: 'input: { id: "1", transactionId: "SWEEP" }',
  addFulfillmentToOrder: `input: { lines: [{ ${LINE} }], handler: { code: "manual-fulfillment", ${NO_ARGUMENTS} } }`,
  transitionFulfillmentToState: 'id: "1", state: "Cancelled"',
  importProducts: 'csvFile: $file',
  createStockLocation: 'input: { name: "Sweep" }',
  deleteStockLocation: 'input: { id: "1" }',
  deleteStockLocations: 'input: [{ id: "1" }]',
  assignStockLocationsToChannel: LOCATION_ON_CHANNEL,
  removeStockLocationsFromChannel: LOCATION_ON_CHANNEL,
  deleteProduct: 'id: "1"',
  deleteProducts: 'ids: ["1"]',
  deleteProductVariant: 'id: "1"',
  deleteProductVariants: 'ids: ["1"]',
  removeProductsFromChannel: 'input: { productIds: ["1"], channelId: "1" }',
  removeProductVariantsFromChannel: 'input: { productVariantIds: ["1"], channelId: "1" }',
};

const variablesIn = (passed: string): string =>
  [passed.includes('$id') ? '$id: ID!' : '', passed.includes('$file') ? '$file: Upload!' : ''].filter(Boolean).join();
const inBrackets = (list: string): string => (list === '' ? '' : `(${list})`);
const SHEET = { bytes: Buffer.from('name\nSweep\n'), name: 'products.csv' };

export const VENDURE_REFUSED_OPERATIONS: readonly SweptOperation<OrderOpsTarget>[] = Object.entries(ARGUMENTS).map(
  ([name, passed]) => ({
    name,
    entity: 'stock Vendure data',
    document: `mutation ${inBrackets(variablesIn(passed))} { ${name}${inBrackets(passed)} { __typename } }`,
    variables: ({ orderId }) => (passed.includes('$id') ? { id: orderId } : {}),
    foreign: { kind: 'code', code: REFUSED_VENDURE_MUTATIONS[name as Refused] },
    ...(passed.includes('$file') ? { upload: () => SHEET } : {}),
  }),
);

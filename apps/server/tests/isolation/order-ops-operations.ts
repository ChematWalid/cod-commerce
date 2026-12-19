import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import type { SweptEndpoints, SweptOperation, SweptRoute } from './endpoint-sweep';
import type { Expectation } from './matrix';
import { LIST_OPERATIONS, LIST_ROUTES } from './order-ops-list-operations';
import { DISCOUNT_OPERATIONS as DISCOUNT_OPS, DISCOUNT_ROUTES } from './order-ops-discount-operations';
import { DETAIL_OPERATIONS as DETAIL_OPS, DETAIL_ROUTES } from './order-ops-edit-operations';
import { type OrderOpsTarget, orderOpsOf } from './order-ops-rows';
import { UPSELL_OPERATIONS as UPSELL_OPS, UPSELL_ROUTES } from './order-ops-upsell-operations';

export type { OrderOpsTarget } from './order-ops-rows';
import type { BusinessWorld } from './world-types';

/**
 * Every order-ops endpoint (plugins/order-ops, P4.S1) as the P4 matrix calls it, aimed at a business's order, cancel
 * reason, custom status and comment. The cells (`cases/order-ops.ts`) are built from these lists, so a new endpoint is
 * one entry here (and the unit test `p4-order-ops-matrix.test.ts` fails until it is). Ids are `String` snowflakes on
 * both surfaces, so GraphQL and REST name the same ids. The settings routes that name no id are covered by the refusal
 * cells and the own-data lists only.
 */

/** The order-ops codes (plugins/order-ops/domain/constants.ts) a foreign id answers. */
const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const CANCEL_REASON_UNKNOWN = 'order-ops.cancel-reason-unknown';
const CUSTOM_STATUS_UNKNOWN = 'order-ops.custom-status-unknown';
const NOT_FOUND = 404;

/** `business`'s seeded rows as a call names them. */
export function orderOpsTargetOf(business: BusinessWorld): OrderOpsTarget {
  const { orderId, exportId, reasonId, statusId, commentId, discountId } = orderOpsOf(business);
  return { orderId, exportId, reasonId, statusId, commentId, discountId, storeId: business.stores[0].id };
}

/** An ISO instant a day ahead, as the schedule action wants (future, within a year). */
const tomorrow = (): string => new Date(Date.now() + 86_400_000).toISOString();

/** A valid duplicate body: another business's order is 404 before the body is priced. */
const DUPLICATE_BODY = {
  orderClient: {
    name: 'Sweep Buyer',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    deliveryType: 'home',
  },
  orderItems: [{ variantId: '1', quantity: 1 }],
};

const restNotFound = (code: string): Expectation => ({ kind: 'status', status: NOT_FOUND, code });
const graphqlNotFound = (code: string): Expectation => ({ kind: 'code', code });

type Route = SweptRoute<OrderOpsTarget>;
type Operation = SweptOperation<OrderOpsTarget>;

/** A route naming the target's order. */
const onOrder = (
  method: Route['method'],
  route: string,
  url: (target: OrderOpsTarget) => string,
  body?: (target: OrderOpsTarget) => Record<string, unknown>,
): Route => ({
  method,
  route,
  entity: route.includes('comments') ? 'order comment' : 'cod order',
  path: url,
  ...(body === undefined ? {} : { body }),
  foreign: restNotFound(ORDER_NOT_FOUND),
});

/** A route that names no id of the business (its own data only). */
const ownRoute = (method: Route['method'], route: string, entity: Route['entity'], body?: Route['body']): Route => ({
  method,
  route,
  entity,
  path: () => route,
  ...(body === undefined ? {} : { body }),
});

const NAMED = { name: 'Sweep', color: 'red' };
const RENAMED = { name: 'Taken over' };

const SETTINGS_ROUTES: readonly Route[] = [
  ownRoute('GET', '/cancel-reasons', 'cancel reason'),
  ownRoute('POST', '/cancel-reasons', 'cancel reason', () => NAMED),
  ownRoute('POST', '/cancel-reasons/suggested', 'cancel reason'),
  ownRoute('GET', '/custom-status', 'custom status'),
  ownRoute('POST', '/custom-status', 'custom status', () => NAMED),
  ownRoute('GET', '/order-settings', 'order settings'),
  ownRoute('PUT', '/order-settings', 'order settings', () => ({ requireCancelReason: false, useLabelStatuses: false })),
  {
    method: 'PATCH',
    route: '/cancel-reasons/:id',
    entity: 'cancel reason',
    path: (t) => `/cancel-reasons/${t.reasonId}`,
    body: () => RENAMED,
    foreign: restNotFound(CANCEL_REASON_UNKNOWN),
  },
  {
    method: 'DELETE',
    route: '/cancel-reasons/:id',
    entity: 'cancel reason',
    path: (t) => `/cancel-reasons/${t.reasonId}`,
    foreign: restNotFound(CANCEL_REASON_UNKNOWN),
  },
  {
    method: 'PATCH',
    route: '/custom-status/:id',
    entity: 'custom status',
    path: (t) => `/custom-status/${t.statusId}`,
    body: () => RENAMED,
    foreign: restNotFound(CUSTOM_STATUS_UNKNOWN),
  },
];

const ACTION_ROUTES: readonly Route[] = [
  onOrder('POST', '/orders/confirm/:id', (t) => `/orders/confirm/${t.orderId}`),
  onOrder(
    'POST',
    '/orders/cancel/:id',
    (t) => `/orders/cancel/${t.orderId}`,
    () => ({}),
  ),
  onOrder(
    'POST',
    '/orders/schedule/:id',
    (t) => `/orders/schedule/${t.orderId}`,
    () => ({ scheduleDate: tomorrow() }),
  ),
  onOrder(
    'PATCH',
    '/orders/:id',
    (t) => `/orders/${t.orderId}`,
    () => ({ status: 'confirmed' }),
  ),
  onOrder('POST', '/orders/:id/trust-device', (t) => `/orders/${t.orderId}/trust-device`),
  onOrder('POST', '/orders/:id/mark-spam', (t) => `/orders/${t.orderId}/mark-spam`),
  onOrder('GET', '/orders/:id/timeline', (t) => `/orders/${t.orderId}/timeline`),
  onOrder('GET', '/orders/:id/comments', (t) => `/orders/${t.orderId}/comments`),
  onOrder(
    'POST',
    '/orders/:id/comments',
    (t) => `/orders/${t.orderId}/comments`,
    () => ({ body: 'Sweep' }),
  ),
  onOrder('DELETE', '/orders/:id/comments/:commentId', (t) => `/orders/${t.orderId}/comments/${t.commentId}`),
];

/** The duplicate and pre-confirm routes (P4.S1 Task 11). */
const DUPLICATE_ROUTES: readonly Route[] = [
  onOrder('GET', '/orders/:id/duplicate-prefill', (t) => `/orders/${t.orderId}/duplicate-prefill`),
  {
    ...onOrder(
      'POST',
      '/orders/:id/duplicate',
      (t) => `/orders/${t.orderId}/duplicate`,
      () => DUPLICATE_BODY,
    ),
    headers: () => ({ [IDEMPOTENCY_KEY_HEADER]: randomUUID() }),
  },
  onOrder('GET', '/orders/:id/pre-confirm', (t) => `/orders/${t.orderId}/pre-confirm`),
];

const REASON_FIELDS = 'id name color askForNote archived sortOrder';
const STATUS_FIELDS = 'id kind name description color isActive';
const ACTION_FIELDS =
  'id orderNumber storeId status customStatus { id name color } statusSince scheduledAt confirmedAt cancelReasonId isSpam';

/** A GraphQL operation that names no id of the business. */
const ownOperation = (name: string, entity: Operation['entity'], document: string): Operation => ({
  name,
  entity,
  document,
  variables: () => ({}),
});

/** An operation naming the target's order, with one more `String!` argument when `extra` is given. */
function onOrderOperation(
  name: string,
  entity: Operation['entity'],
  shape: { readonly type: 'query' | 'mutation'; readonly selection: string },
  extra?: { readonly name: string; readonly value: (target: OrderOpsTarget) => string },
): Operation {
  const declared = extra === undefined ? '' : `, $${extra.name}: String!`;
  const passed = extra === undefined ? '' : `, ${extra.name}: $${extra.name}`;
  return {
    name,
    entity,
    document: `${shape.type} ($id: String!${declared}) { ${name}(id: $id${passed})${shape.selection} }`,
    variables: (t) => ({ id: t.orderId, ...(extra === undefined ? {} : { [extra.name]: extra.value(t) }) }),
    foreign: graphqlNotFound(ORDER_NOT_FOUND),
  };
}

const action = { type: 'mutation', selection: ` { ${ACTION_FIELDS} }` } as const;

const SETTINGS_OPERATIONS: readonly Operation[] = [
  ownOperation('cancelReasons', 'cancel reason', `query { cancelReasons { ${REASON_FIELDS} } }`),
  ownOperation('customStatuses', 'custom status', `query { customStatuses { ${STATUS_FIELDS} } }`),
  ownOperation('orderSettings', 'order settings', 'query { orderSettings { requireCancelReason useLabelStatuses } }'),
  ownOperation('seedSuggestedCancelReasons', 'cancel reason', 'mutation { seedSuggestedCancelReasons { id } }'),
  ownOperation(
    'createCancelReason',
    'cancel reason',
    `mutation { createCancelReason(input: { name: "Sweep op", color: "red" }) { ${REASON_FIELDS} } }`,
  ),
  ownOperation(
    'createCustomStatus',
    'custom status',
    `mutation { createCustomStatus(input: { name: "Sweep op", color: "red" }) { ${STATUS_FIELDS} } }`,
  ),
  ownOperation(
    'updateOrderSettings',
    'order settings',
    'mutation { updateOrderSettings(input: { requireCancelReason: false, useLabelStatuses: false }) { useLabelStatuses } }',
  ),
  {
    name: 'updateCancelReason',
    entity: 'cancel reason',
    document: 'mutation ($id: String!) { updateCancelReason(id: $id, input: { name: "Taken over" }) { id } }',
    variables: (t) => ({ id: t.reasonId }),
    foreign: graphqlNotFound(CANCEL_REASON_UNKNOWN),
  },
  {
    name: 'archiveCancelReason',
    entity: 'cancel reason',
    document: 'mutation ($id: String!) { archiveCancelReason(id: $id) { id } }',
    variables: (t) => ({ id: t.reasonId }),
    foreign: graphqlNotFound(CANCEL_REASON_UNKNOWN),
  },
  {
    name: 'updateCustomStatus',
    entity: 'custom status',
    document: 'mutation ($id: String!) { updateCustomStatus(id: $id, input: { name: "Taken over" }) { id } }',
    variables: (t) => ({ id: t.statusId }),
    foreign: graphqlNotFound(CUSTOM_STATUS_UNKNOWN),
  },
];

const ACTION_OPERATIONS: readonly Operation[] = [
  onOrderOperation('confirmCodOrder', 'cod order', action),
  onOrderOperation('cancelCodOrder', 'cod order', action),
  onOrderOperation('setCodOrderStatus', 'cod order', action, { name: 'status', value: () => 'confirmed' }),
  onOrderOperation('scheduleCodOrder', 'cod order', action, { name: 'scheduleDate', value: tomorrow }),
  onOrderOperation('trustCodOrderDevice', 'cod order', action),
  onOrderOperation('markCodOrderSpam', 'cod order', action),
  onOrderOperation('codOrderTimeline', 'cod order', {
    type: 'query',
    selection: ' { statusHistory { date status duration } events { at kind from to actorKind actorId commentId } }',
  }),
  onOrderOperation('codOrderComments', 'order comment', {
    type: 'query',
    selection: ' { id body authorId createdAt }',
  }),
  onOrderOperation(
    'addCodOrderComment',
    'order comment',
    { type: 'mutation', selection: ' { id body authorId createdAt }' },
    { name: 'body', value: () => 'Sweep' },
  ),
  onOrderOperation(
    'deleteCodOrderComment',
    'order comment',
    { type: 'mutation', selection: '' },
    {
      name: 'commentId',
      value: (t) => t.commentId,
    },
  ),
];

/** The duplicate and pre-confirm operations (P4.S1 Task 11). */
const DUPLICATE_OPERATIONS: readonly Operation[] = [
  onOrderOperation('codOrderDuplicatePrefill', 'cod order', {
    type: 'query',
    selection: ' { copiedFrom calculated { total } }',
  }),
  onOrderOperation('codOrderPreConfirm', 'cod order', {
    type: 'query',
    selection: ' { warnings { checkId } blocked { checkId reason } }',
  }),
  {
    name: 'duplicateCodOrder',
    entity: 'cod order',
    document:
      'mutation ($id: String!, $input: DuplicateCodOrderInput!, $key: String!) { duplicateCodOrder(id: $id, input: $input, idempotencyKey: $key) { id orderNumber status } }',
    variables: (t) => ({ id: t.orderId, input: DUPLICATE_BODY, key: randomUUID() }),
    foreign: graphqlNotFound(ORDER_NOT_FOUND),
  },
];

export const ORDER_OPS_ENDPOINTS: SweptEndpoints<OrderOpsTarget> = {
  prefix: 'orderOps',
  operations: [
    ...SETTINGS_OPERATIONS,
    ...ACTION_OPERATIONS,
    ...DUPLICATE_OPERATIONS,
    ...DETAIL_OPS,
    ...DISCOUNT_OPS,
    ...UPSELL_OPS,
    ...LIST_OPERATIONS,
  ],
  routes: [
    ...SETTINGS_ROUTES,
    ...ACTION_ROUTES,
    ...DUPLICATE_ROUTES,
    ...DETAIL_ROUTES,
    ...DISCOUNT_ROUTES,
    ...UPSELL_ROUTES,
    ...LIST_ROUTES,
  ],
  targetOf: orderOpsTargetOf,
  restTargetOf: orderOpsTargetOf,
};

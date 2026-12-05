/**
 * The registry of every order-ops handler: its route or operation, the permission its guard asks, what another
 * business gets back, and a call aimed at a target business's ids. The coverage test checks it against the decorators;
 * the isolation sweep calls every `not-found` entry with another business's ids.
 */
import type { PermissionKey } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { DISCOUNT_OPERATIONS, DISCOUNT_ROUTES } from './endpoint-registry-discounts';

/** The ids of one business a call names; the sweep fills them with B's and calls as A. */
export interface TargetIds {
  /** A pending order's public id. */
  readonly orderId: string;
  readonly reasonId: string;
  readonly statusId: string;
  /** A live comment on that order. */
  readonly commentId: string;
}

/**
 * `not-found`: the entry's code, 404 over REST, and nothing of the target changes. `own-only`: the call names no id
 * and only ever reads or writes the caller's own business (covered by the settings isolation tests).
 */
export type ForeignOutcome = 'not-found' | 'own-only';

type Body = (ids: TargetIds) => Readonly<Record<string, unknown>>;

/** One REST route. */
export interface RouteEntry {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly route: string;
  readonly access: PermissionKey;
  readonly foreign: ForeignOutcome;
  readonly notFound?: string;
  readonly url: (ids: TargetIds) => string;
  readonly body?: Body;
}

/** One Admin API operation. */
export interface OperationEntry {
  readonly operation: string;
  readonly access: PermissionKey;
  readonly foreign: ForeignOutcome;
  readonly notFound?: string;
  readonly document: string;
  readonly variables: Body;
}

const VIEW = 'orders.view';
const SETTINGS = 'store.settings.edit';
/** A callback a day ahead, as the shared schema wants (future, within a year). */
export const tomorrow = (): string => new Date(Date.now() + 86_400_000).toISOString();

/** The fields of an action's answer. */
export const RESULT_FIELDS =
  'id orderNumber storeId status customStatus { id name color } statusSince scheduledAt confirmedAt cancelReasonId isSpam warnings { checkId message lines }';

const own = (method: RouteEntry['method'], route: string, access: PermissionKey, body?: Body): RouteEntry => ({
  method,
  route,
  access,
  foreign: 'own-only',
  url: () => route,
  ...(body === undefined ? {} : { body }),
});

/** A route on the target's order; `route` may start with its method (`POST` when it does not). */
const onOrder = (
  route: string,
  access: PermissionKey,
  url: (id: string, ids: TargetIds) => string,
  body?: Body,
): RouteEntry => {
  const [method, path] = route.includes(' ') ? route.split(' ') : ['POST', route];
  return {
    method: method as RouteEntry['method'],
    route: path ?? route,
    access,
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    url: (ids) => url(ids.orderId, ids),
    ...(body === undefined ? {} : { body }),
  };
};

/** A valid duplicate body: a buyer and one line of any variant (another business's order is 404 before pricing). */
export const DUPLICATE_BODY = {
  orderClient: {
    name: 'Sweep Buyer',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    deliveryType: 'home',
  },
  orderItems: [{ variantId: '1', quantity: 1 }],
} as const;

/** A valid custom field definition; it names no id of another business. */
export const SWEEP_FIELD = {
  key: 'sweep',
  label: { ar: 'اختبار', en: 'Sweep' },
  kind: 'text',
  required: false,
  active: true,
} as const;

/** A valid edit body: the duplicate's buyer, one line and a total (another business's order is 404 before pricing). */
export const EDIT_BODY = {
  lines: [{ variantId: '1', quantity: 1 }],
  client: DUPLICATE_BODY.orderClient,
  expectedTotal: 0,
} as const;

/** A valid contact edit body (another business's order is 404 before pricing). */
export const CONTACT_BODY = { name: 'Sweep Buyer', phone: '+213555123456', address: 'Rue 1' } as const;

/** Every REST route the plugin's controllers declare. */
export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  own('GET', '/cancel-reasons', VIEW),
  own('POST', '/cancel-reasons', SETTINGS, () => ({ name: 'Sweep', color: 'red' })),
  own('POST', '/cancel-reasons/suggested', SETTINGS),
  own('GET', '/custom-status', VIEW),
  own('POST', '/custom-status', SETTINGS, () => ({ name: 'Sweep', color: 'red' })),
  own('GET', '/order-settings', VIEW),
  own('PUT', '/order-settings', SETTINGS, () => ({ requireCancelReason: false, useLabelStatuses: false })),
  {
    method: 'PATCH',
    route: '/cancel-reasons/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    url: (ids) => `/cancel-reasons/${ids.reasonId}`,
    body: () => ({ name: 'Taken over' }),
  },
  {
    method: 'DELETE',
    route: '/cancel-reasons/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    url: (ids) => `/cancel-reasons/${ids.reasonId}`,
  },
  {
    method: 'PATCH',
    route: '/custom-status/:id',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CUSTOM_STATUS_UNKNOWN,
    url: (ids) => `/custom-status/${ids.statusId}`,
    body: () => ({ name: 'Taken over' }),
  },
  onOrder('/orders/confirm/:id', 'orders.confirm', (id) => `/orders/confirm/${id}`),
  onOrder(
    '/orders/cancel/:id',
    'orders.cancel',
    (id) => `/orders/cancel/${id}`,
    () => ({}),
  ),
  onOrder(
    '/orders/schedule/:id',
    'orders.schedule',
    (id) => `/orders/schedule/${id}`,
    () => ({ scheduleDate: tomorrow() }),
  ),
  onOrder(
    'PATCH /orders/:id',
    VIEW,
    (id) => `/orders/${id}`,
    () => ({ status: 'confirmed' }),
  ),
  onOrder('/orders/:id/trust-device', 'orders.edit', (id) => `/orders/${id}/trust-device`),
  onOrder('/orders/:id/mark-spam', 'orders.edit', (id) => `/orders/${id}/mark-spam`),
  onOrder('GET /orders/:id/timeline', VIEW, (id) => `/orders/${id}/timeline`),
  onOrder('GET /orders/:id/comments', VIEW, (id) => `/orders/${id}/comments`),
  onOrder(
    '/orders/:id/comments',
    'orders.comment',
    (id) => `/orders/${id}/comments`,
    () => ({ body: 'Sweep' }),
  ),
  onOrder(
    'DELETE /orders/:id/comments/:commentId',
    'orders.comments.delete',
    (id, ids) => `/orders/${id}/comments/${ids.commentId}`,
  ),
  onOrder('GET /orders/:id/duplicate-prefill', 'orders.create', (id) => `/orders/${id}/duplicate-prefill`),
  onOrder(
    '/orders/:id/duplicate',
    'orders.create',
    (id) => `/orders/${id}/duplicate`,
    () => DUPLICATE_BODY,
  ),
  onOrder('GET /orders/:id/pre-confirm', 'orders.confirm', (id) => `/orders/${id}/pre-confirm`),
  own('POST', '/orders/quote', 'orders.create', () => DUPLICATE_BODY),
  own('POST', '/orders', 'orders.create', () => DUPLICATE_BODY),
  own('GET', '/orders/custom-field-definitions', VIEW),
  own('PUT', '/orders/custom-field-definitions', SETTINGS, () => ({ fields: [SWEEP_FIELD] })),
  onOrder('GET /orders/:id/custom-fields', VIEW, (id) => `/orders/${id}/custom-fields`),
  onOrder(
    'PUT /orders/:id/custom-fields',
    'orders.edit',
    (id) => `/orders/${id}/custom-fields`,
    () => ({ values: {} }),
  ),
  onOrder(
    '/orders/:id/edit-preview',
    'orders.edit',
    (id) => `/orders/${id}/edit-preview`,
    () => EDIT_BODY,
  ),
  ...DISCOUNT_ROUTES,
  onOrder(
    '/orders/:id/edit',
    'orders.edit',
    (id) => `/orders/${id}/edit`,
    () => EDIT_BODY,
  ),
  onOrder('GET /orders/client-history', VIEW, (id) => `/orders/client-history?orderId=${id}`),
  onOrder(
    'PATCH /orders/:id/contact',
    'orders.edit',
    (id) => `/orders/${id}/contact`,
    () => CONTACT_BODY,
  ),
];

const ownOperation = (operation: string, access: PermissionKey, document: string): OperationEntry => ({
  operation,
  access,
  foreign: 'own-only',
  document,
  variables: () => ({}),
});

/**
 * An operation on the target's order (a mutation answering the order by default); `extra` declares and passes one more
 * `String!` argument.
 */
const orderOperation = (
  operation: string,
  access: PermissionKey,
  extra?: { readonly name: string; readonly value: (ids: TargetIds) => string },
  shape: { readonly type: 'query' | 'mutation'; readonly selection: string } = {
    type: 'mutation',
    selection: ` { ${RESULT_FIELDS} }`,
  },
): OperationEntry => {
  const declared = extra === undefined ? '' : `, $${extra.name}: String!`;
  const passed = extra === undefined ? '' : `, ${extra.name}: $${extra.name}`;
  return {
    operation,
    access,
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document: `${shape.type} ($id: String!${declared}) { ${operation}(id: $id${passed})${shape.selection} }`,
    variables: (ids) => ({ id: ids.orderId, ...(extra === undefined ? {} : { [extra.name]: extra.value(ids) }) }),
  };
};

const COMMENT_FIELDS = 'id body authorId createdAt';
/** The fields of a timeline answer. */
export const TIMELINE_FIELDS =
  'statusHistory { date status duration } events { at kind from to actorKind actorId commentId cancelReasonId scheduledAt changedFields }';

const REASON_FIELDS = 'id name color askForNote archived sortOrder';
const STATUS_FIELDS = 'id kind name description color isActive';

/** An edit operation on the target's order, answering the preview's delta. */
const editOperation = (operation: string, type: 'query' | 'mutation'): OperationEntry => ({
  operation,
  access: 'orders.edit',
  foreign: 'not-found',
  notFound: C.ORDER_NOT_FOUND,
  document: `${type} ($id: String!, $input: CodOrderEditInput!) { ${operation}(id: $id, input: $input) { delta } }`,
  variables: (ids) => ({ id: ids.orderId, input: EDIT_BODY }),
});

/** Every Admin API operation the plugin's resolvers declare. */
export const OPERATION_REGISTRY: readonly OperationEntry[] = [
  ownOperation('cancelReasons', VIEW, `query { cancelReasons { ${REASON_FIELDS} } }`),
  ownOperation('customStatuses', VIEW, `query { customStatuses { ${STATUS_FIELDS} } }`),
  ownOperation('orderSettings', VIEW, 'query { orderSettings { requireCancelReason useLabelStatuses } }'),
  ownOperation('seedSuggestedCancelReasons', SETTINGS, `mutation { seedSuggestedCancelReasons { id } }`),
  {
    ...ownOperation('createCancelReason', SETTINGS, ''),
    document: `mutation { createCancelReason(input: { name: "Sweep op", color: "red" }) { ${REASON_FIELDS} } }`,
  },
  {
    ...ownOperation('createCustomStatus', SETTINGS, ''),
    document: `mutation { createCustomStatus(input: { name: "Sweep op", color: "red" }) { ${STATUS_FIELDS} } }`,
  },
  {
    ...ownOperation('updateOrderSettings', SETTINGS, ''),
    document:
      'mutation { updateOrderSettings(input: { requireCancelReason: false, useLabelStatuses: false }) { useLabelStatuses } }',
  },
  {
    operation: 'updateCancelReason',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    document: `mutation ($id: String!) { updateCancelReason(id: $id, input: { name: "Taken over" }) { id } }`,
    variables: (ids) => ({ id: ids.reasonId }),
  },
  {
    operation: 'archiveCancelReason',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CANCEL_REASON_UNKNOWN,
    document: `mutation ($id: String!) { archiveCancelReason(id: $id) { id } }`,
    variables: (ids) => ({ id: ids.reasonId }),
  },
  {
    operation: 'updateCustomStatus',
    access: SETTINGS,
    foreign: 'not-found',
    notFound: C.CUSTOM_STATUS_UNKNOWN,
    document: `mutation ($id: String!) { updateCustomStatus(id: $id, input: { name: "Taken over" }) { id } }`,
    variables: (ids) => ({ id: ids.statusId }),
  },
  orderOperation('confirmCodOrder', 'orders.confirm'),
  orderOperation('cancelCodOrder', 'orders.cancel'),
  orderOperation('setCodOrderStatus', VIEW, { name: 'status', value: () => 'confirmed' }),
  orderOperation('scheduleCodOrder', 'orders.schedule', { name: 'scheduleDate', value: tomorrow }),
  orderOperation('trustCodOrderDevice', 'orders.edit'),
  orderOperation('markCodOrderSpam', 'orders.edit'),
  orderOperation('codOrderTimeline', VIEW, undefined, { type: 'query', selection: ` { ${TIMELINE_FIELDS} }` }),
  orderOperation('codOrderComments', VIEW, undefined, { type: 'query', selection: ` { ${COMMENT_FIELDS} }` }),
  orderOperation(
    'addCodOrderComment',
    'orders.comment',
    { name: 'body', value: () => 'Sweep' },
    { type: 'mutation', selection: ` { ${COMMENT_FIELDS} }` },
  ),
  orderOperation(
    'deleteCodOrderComment',
    'orders.comments.delete',
    { name: 'commentId', value: (ids) => ids.commentId },
    { type: 'mutation', selection: '' },
  ),
  orderOperation('codOrderDuplicatePrefill', 'orders.create', undefined, {
    type: 'query',
    selection: ' { copiedFrom calculated { total } }',
  }),
  orderOperation('codOrderPreConfirm', 'orders.confirm', undefined, {
    type: 'query',
    selection: ' { warnings { checkId } blocked { checkId reason } }',
  }),
  {
    operation: 'duplicateCodOrder',
    access: 'orders.create',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $input: DuplicateCodOrderInput!, $key: String!) { duplicateCodOrder(id: $id, input: $input, idempotencyKey: $key) { id orderNumber status } }',
    variables: (ids) => ({ id: ids.orderId, input: DUPLICATE_BODY, key: '00000000-0000-4000-8000-000000000496' }),
  },
  ownOperation(
    'codOrderQuote',
    'orders.create',
    'query ($input: CodOrderQuoteInput!) { codOrderQuote(input: $input) { total } }',
  ),
  ownOperation(
    'createCodOrder',
    'orders.create',
    'mutation ($input: CreateCodOrderInput!, $key: String!) { createCodOrder(input: $input, idempotencyKey: $key) { id } }',
  ),
  ownOperation(
    'orderCustomFieldDefinitions',
    VIEW,
    'query { orderCustomFieldDefinitions { id key label { ar en } kind options required active sortOrder } }',
  ),
  {
    ...ownOperation('saveOrderCustomFieldDefinitions', SETTINGS, ''),
    document: `mutation { saveOrderCustomFieldDefinitions(fields: [{ key: "sweep_op", label: { ar: "اختبار", en: "Sweep" }, kind: "text", required: false, active: true }]) { id } }`,
  },
  orderOperation('codOrderCustomFields', VIEW, undefined, {
    type: 'query',
    selection: ' { values missingFields }',
  }),
  {
    operation: 'setCodOrderCustomFields',
    access: 'orders.edit',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $values: JSON!) { setCodOrderCustomFields(id: $id, values: $values) { values missingFields } }',
    variables: (ids) => ({ id: ids.orderId, values: {} }),
  },
  editOperation('codOrderEditPreview', 'query'),
  ...DISCOUNT_OPERATIONS,
  editOperation('editCodOrder', 'mutation'),
  {
    operation: 'codOrderClientHistory',
    access: VIEW,
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document: 'query ($id: String!) { codOrderClientHistory(orderId: $id) { orders delivered returned cancelled } }',
    variables: (ids) => ({ id: ids.orderId }),
  },
  {
    operation: 'editCodOrderContact',
    access: 'orders.edit',
    foreign: 'not-found',
    notFound: C.ORDER_NOT_FOUND,
    document:
      'mutation ($id: String!, $input: CodOrderContactInput!) { editCodOrderContact(id: $id, input: $input) { carrierNotified } }',
    variables: (ids) => ({ id: ids.orderId, input: CONTACT_BODY }),
  },
];

export const operationKey = (entry: OperationEntry): string => entry.operation;
export const routeKey = (entry: RouteEntry): string => `${entry.method} ${entry.route}`;

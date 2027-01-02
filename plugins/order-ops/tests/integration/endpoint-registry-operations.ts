/** Every Admin API operation the plugin's resolvers declare, by feature. */
import type { PermissionKey } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { DETAIL_OPERATIONS } from './endpoint-registry-detail';
import { DISCOUNT_OPERATIONS } from './endpoint-registry-discounts';
import { UPSELL_OPERATIONS } from './endpoint-registry-upsell';
import { LIST_OPERATIONS } from './endpoint-registry-list';
import {
  CONTACT_BODY,
  DUPLICATE_BODY,
  EDIT_BODY,
  EDIT_ORDER,
  RESULT_FIELDS,
  SETTINGS,
  VIEW,
  tomorrow,
  type OperationEntry,
  type TargetIds,
} from './endpoint-registry-kit';

export const ownOperation = (operation: string, access: PermissionKey, document: string): OperationEntry => ({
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
  access: EDIT_ORDER,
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
  orderOperation('unmarkCodOrderSpam', 'orders.spam.unmark'),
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
  ...DETAIL_OPERATIONS,
  ...UPSELL_OPERATIONS,
  ...LIST_OPERATIONS,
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

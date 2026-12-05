import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-operations';

/** The custom order field endpoints (P4.S3 Task 9): the definitions name no id, the values name the order. */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ENTITY = 'order custom field';

const CUSTOM_FIELD = {
  key: 'sweep_field',
  label: { ar: 'اختبار', en: 'Sweep' },
  kind: 'text',
  required: false,
  active: true,
};

type Route = SweptRoute<OrderOpsTarget>;
type Operation = SweptOperation<OrderOpsTarget>;

const onOrderRoute = (method: Route['method'], body?: Route['body']): Route => ({
  method,
  route: '/orders/:id/custom-fields',
  entity: ENTITY,
  path: (t) => `/orders/${t.orderId}/custom-fields`,
  ...(body === undefined ? {} : { body }),
  foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
});

export const CUSTOM_FIELD_ROUTES: readonly Route[] = [
  {
    method: 'GET',
    route: '/orders/custom-field-definitions',
    entity: ENTITY,
    path: () => '/orders/custom-field-definitions',
  },
  {
    method: 'PUT',
    route: '/orders/custom-field-definitions',
    entity: ENTITY,
    path: () => '/orders/custom-field-definitions',
    body: () => ({ fields: [CUSTOM_FIELD] }),
  },
  onOrderRoute('GET'),
  onOrderRoute('PUT', () => ({ values: {} })),
];

const own = (name: string, document: string): Operation => ({ name, entity: ENTITY, document, variables: () => ({}) });

export const CUSTOM_FIELD_OPERATIONS: readonly Operation[] = [
  own(
    'orderCustomFieldDefinitions',
    'query { orderCustomFieldDefinitions { id key label { ar en } kind options required active sortOrder } }',
  ),
  own(
    'saveOrderCustomFieldDefinitions',
    `mutation { saveOrderCustomFieldDefinitions(fields: [{ key: "sweep_op", label: { ar: "اختبار", en: "Sweep" }, kind: "text", required: false, active: true }]) { id } }`,
  ),
  {
    name: 'codOrderCustomFields',
    entity: ENTITY,
    document: 'query ($id: String!) { codOrderCustomFields(id: $id) { values missingFields } }',
    variables: (t) => ({ id: t.orderId }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'setCodOrderCustomFields',
    entity: ENTITY,
    document:
      'mutation ($id: String!, $values: JSON!) { setCodOrderCustomFields(id: $id, values: $values) { values missingFields } }',
    variables: (t) => ({ id: t.orderId, values: {} }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
];

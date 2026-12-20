import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import { CLIENT_HISTORY_OPERATIONS, CLIENT_HISTORY_ROUTES } from './order-ops-client-history-operations';
import { ORDER_DETAIL_OPERATIONS, ORDER_DETAIL_ROUTES } from './order-ops-detail-operations';
import { CREATE_OPERATIONS, CREATE_ROUTES } from './order-ops-create-operations';
import { CUSTOM_FIELD_OPERATIONS, CUSTOM_FIELD_ROUTES } from './order-ops-custom-field-operations';

/** The order edit endpoints (P4.S3 Task 5): each names the order, so another business's is 404 before any pricing. */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ENTITY = 'cod order';

/** The ids an edit call names: the order only. */
interface EditTarget {
  readonly orderId: string;
}

/** A valid edit body: one line, a buyer and a total. */
const EDIT_BODY = {
  lines: [{ variantId: '1', quantity: 1 }],
  client: { name: 'Sweep Buyer', phone: '+213555123456', wilayaCode: '16', communeOns: '1601', deliveryType: 'home' },
  expectedTotal: 0,
};

const editRoute = (route: string): SweptRoute<EditTarget> => ({
  method: 'POST',
  route: `/orders/:id/${route}`,
  entity: ENTITY,
  path: (t) => `/orders/${t.orderId}/${route}`,
  body: () => EDIT_BODY,
  foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
});

/** The merge (P4.S5b) names the order only: another business's or an unreachable store's is 404, nothing merged. */
const MERGE_ROUTE: SweptRoute<EditTarget> = {
  method: 'POST',
  route: '/orders/:id/merge',
  entity: ENTITY,
  path: (t) => `/orders/${t.orderId}/merge`,
  foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
};

const EDIT_ROUTES: readonly SweptRoute<EditTarget>[] = [editRoute('edit-preview'), editRoute('edit'), MERGE_ROUTE];

const editOperation = (name: string, type: 'query' | 'mutation'): SweptOperation<EditTarget> => ({
  name,
  entity: ENTITY,
  document: `${type} ($id: String!, $input: CodOrderEditInput!) { ${name}(id: $id, input: $input) { delta } }`,
  variables: (t) => ({ id: t.orderId, input: EDIT_BODY }),
  foreign: { kind: 'code', code: ORDER_NOT_FOUND },
});

const EDIT_OPERATIONS: readonly SweptOperation<EditTarget>[] = [
  editOperation('codOrderEditPreview', 'query'),
  editOperation('editCodOrder', 'mutation'),
];

/** Every P4.S3 endpoint the matrix sweeps: custom fields (Task 9), the edit (Task 5) and the create (Task 10). */
export const DETAIL_ROUTES = [
  ...CUSTOM_FIELD_ROUTES,
  ...EDIT_ROUTES,
  ...CREATE_ROUTES,
  ...CLIENT_HISTORY_ROUTES,
  ...ORDER_DETAIL_ROUTES,
];
export const DETAIL_OPERATIONS = [
  ...CUSTOM_FIELD_OPERATIONS,
  ...EDIT_OPERATIONS,
  ...CREATE_OPERATIONS,
  ...CLIENT_HISTORY_OPERATIONS,
  ...ORDER_DETAIL_OPERATIONS,
];

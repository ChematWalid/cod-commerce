import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/**
 * The client history and contact edit (P4.S3 Task 8, D4305): each names the order, so another business's is 404
 * before any phone is read or priced.
 */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ENTITY = 'cod order';
const CONTACT_BODY = { name: 'Sweep Buyer', phone: '+213555123456', address: 'Rue 1' };

export const CLIENT_HISTORY_ROUTES: readonly SweptRoute<OrderOpsTarget>[] = [
  {
    method: 'GET',
    route: '/orders/client-history',
    entity: ENTITY,
    path: (t) => `/orders/client-history?orderId=${t.orderId}`,
    foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
  },
  {
    method: 'PATCH',
    route: '/orders/:id/contact',
    entity: ENTITY,
    path: (t) => `/orders/${t.orderId}/contact`,
    body: () => CONTACT_BODY,
    foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
  },
];

export const CLIENT_HISTORY_OPERATIONS: readonly SweptOperation<OrderOpsTarget>[] = [
  {
    name: 'codOrderClientHistory',
    entity: ENTITY,
    document: 'query ($id: String!) { codOrderClientHistory(orderId: $id) { orders } }',
    variables: (t) => ({ id: t.orderId }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
  {
    name: 'editCodOrderContact',
    entity: ENTITY,
    document:
      'mutation ($id: String!, $input: CodOrderContactInput!) { editCodOrderContact(id: $id, input: $input) { carrierNotified } }',
    variables: (t) => ({ id: t.orderId, input: CONTACT_BODY }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
];

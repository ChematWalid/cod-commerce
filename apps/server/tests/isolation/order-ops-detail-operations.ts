import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/** The order detail read model (P4.S3 Task 11, D4308): it names the order, so another business's is 404 before any read. */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ENTITY = 'cod order';

export const ORDER_DETAIL_ROUTES: readonly SweptRoute<OrderOpsTarget>[] = [
  {
    method: 'GET',
    route: '/orders/:id/detail',
    entity: ENTITY,
    path: (t) => `/orders/${t.orderId}/detail`,
    foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
  },
  {
    method: 'GET',
    route: '/orders/:id/stock',
    entity: ENTITY,
    path: (t) => `/orders/${t.orderId}/stock`,
    foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
  },
];

export const ORDER_DETAIL_OPERATIONS: readonly SweptOperation<OrderOpsTarget>[] = [
  {
    name: 'codOrderDetail',
    entity: ENTITY,
    document: 'query ($id: String!) { codOrderDetail(id: $id) { id } }',
    variables: (t) => ({ id: t.orderId }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
];

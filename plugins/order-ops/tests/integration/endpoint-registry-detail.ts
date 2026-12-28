import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';

/** The order detail handlers (P4.S3 Task 11), apart so the registry files stay in size; both read with `orders.view`. */

/** The ids an entry names (the registry's `TargetIds`, kept apart so this file imports nothing of the registry). */
interface Ids {
  readonly orderId: string;
}

const onOrder = { access: 'orders.view', foreign: 'not-found', notFound: C.ORDER_NOT_FOUND } as const;

export const DETAIL_ROUTES = [
  { ...onOrder, method: 'GET', route: '/orders/:id/detail', url: (ids: Ids) => `/orders/${ids.orderId}/detail` },
  {
    ...onOrder,
    access: 'orders.stock-warnings.view',
    method: 'GET',
    route: '/orders/:id/stock',
    url: (ids: Ids) => `/orders/${ids.orderId}/stock`,
  },
] as const;

export const DETAIL_OPERATIONS = [
  {
    ...onOrder,
    operation: 'codOrderDetail',
    document: 'query ($id: String!) { codOrderDetail(id: $id) { id allowedActions capabilities { ban } } }',
    variables: (ids: Ids) => ({ id: ids.orderId }),
  },
] as const;

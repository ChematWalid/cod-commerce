import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/** The duplicate and pre-confirm endpoints (P4.S1 Task 11): another business's order is 404 before any pricing. */

const ORDER_NOT_FOUND = 'order-ops.order-not-found';
const ENTITY = 'cod order';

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

const restRoute = (
  method: SweptRoute<OrderOpsTarget>['method'],
  route: string,
  extra: Partial<SweptRoute<OrderOpsTarget>> = {},
): SweptRoute<OrderOpsTarget> => ({
  method,
  route,
  entity: ENTITY,
  path: (t) => route.replace(':id', t.orderId),
  foreign: { kind: 'status', status: 404, code: ORDER_NOT_FOUND },
  ...extra,
});

export const DUPLICATE_ROUTES: readonly SweptRoute<OrderOpsTarget>[] = [
  restRoute('GET', '/orders/:id/duplicate-prefill'),
  restRoute('POST', '/orders/:id/duplicate', {
    body: () => DUPLICATE_BODY,
    headers: () => ({ [IDEMPOTENCY_KEY_HEADER]: randomUUID() }),
  }),
  restRoute('GET', '/orders/:id/pre-confirm'),
];

const queryOn = (name: string, selection: string): SweptOperation<OrderOpsTarget> => ({
  name,
  entity: ENTITY,
  document: `query ($id: String!) { ${name}(id: $id) ${selection} }`,
  variables: (t) => ({ id: t.orderId }),
  foreign: { kind: 'code', code: ORDER_NOT_FOUND },
});

export const DUPLICATE_OPERATIONS: readonly SweptOperation<OrderOpsTarget>[] = [
  queryOn('codOrderDuplicatePrefill', '{ copiedFrom calculated { total } }'),
  queryOn('codOrderPreConfirm', '{ warnings { checkId } blocked { checkId reason } }'),
  {
    name: 'duplicateCodOrder',
    entity: ENTITY,
    document:
      'mutation ($id: String!, $input: DuplicateCodOrderInput!, $key: String!) { duplicateCodOrder(id: $id, input: $input, idempotencyKey: $key) { id orderNumber status } }',
    variables: (t) => ({ id: t.orderId, input: DUPLICATE_BODY, key: randomUUID() }),
    foreign: { kind: 'code', code: ORDER_NOT_FOUND },
  },
];

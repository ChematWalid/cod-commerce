import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import type { SweptOperation, SweptRoute } from './endpoint-sweep';
import type { OrderOpsTarget } from './order-ops-rows';

/**
 * The create order endpoints (P4.S3 Task 10). They name a store, not a row of the business, so they have no not-found
 * cell; the refusal cells call them on a store the caller may not reach (403, FORBIDDEN on GraphQL).
 */

const ENTITY = 'cod order';

/** A valid quote body in the target's first store. */
const quoteBody = (t: OrderOpsTarget): Record<string, unknown> => ({
  storeId: t.storeId,
  orderClient: {
    name: 'Sweep Buyer',
    phone: '+213555123456',
    wilayaCode: '16',
    communeOns: '1601',
    deliveryType: 'home',
  },
  orderItems: [{ variantId: '1', quantity: 1 }],
});

const createBody = (t: OrderOpsTarget): Record<string, unknown> => ({ ...quoteBody(t), expectedTotal: 0 });

export const CREATE_ROUTES: readonly SweptRoute<OrderOpsTarget>[] = [
  {
    method: 'POST',
    route: '/orders/quote',
    entity: ENTITY,
    path: () => '/orders/quote',
    body: quoteBody,
  },
  {
    method: 'POST',
    route: '/orders',
    entity: ENTITY,
    path: () => '/orders',
    body: createBody,
    headers: () => ({ [IDEMPOTENCY_KEY_HEADER]: randomUUID() }),
  },
];

export const CREATE_OPERATIONS: readonly SweptOperation<OrderOpsTarget>[] = [
  {
    name: 'codOrderQuote',
    entity: ENTITY,
    document: 'query ($input: CodOrderQuoteInput!) { codOrderQuote(input: $input) { total } }',
    variables: (t) => ({ input: quoteBody(t) }),
  },
  {
    name: 'createCodOrder',
    entity: ENTITY,
    document:
      'mutation ($input: CreateCodOrderInput!, $key: String!) { createCodOrder(input: $input, idempotencyKey: $key) { id } }',
    variables: (t) => ({ input: createBody(t), key: randomUUID() }),
  },
];

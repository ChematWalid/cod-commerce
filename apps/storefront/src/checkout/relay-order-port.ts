import {
  orderQuoteMismatchSchema,
  publicOrderAcceptedSchema,
  type PublicOrderDraftInput,
  STOREFRONT_RELAY_PATHS,
} from '@cod/shared';
import type { OrderPostAnswer, OrderSubmitPort } from './order-submit.port';

/** The statuses of `POST /api/store/orders` the form tells apart. */
const ORDER_STATUS = { conflict: 409, badRequest: 400, unprocessable: 422 } as const;
const REFUSALS: readonly number[] = [ORDER_STATUS.badRequest, ORDER_STATUS.unprocessable];

const FAILED: OrderPostAnswer = { kind: 'failed' };

function logOrderFailure(event: string, error?: unknown): void {
  const errorClass = error === undefined ? undefined : error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
}

async function answerOf(response: Response): Promise<OrderPostAnswer> {
  if (response.ok) {
    const accepted = publicOrderAcceptedSchema.safeParse(await response.json());
    return accepted.success ? { kind: 'accepted', accepted: accepted.data } : FAILED;
  }
  if (response.status === ORDER_STATUS.conflict) {
    const mismatch = orderQuoteMismatchSchema.safeParse(await response.json());
    return mismatch.success ? { kind: 'mismatch', quote: mismatch.data.quote } : FAILED;
  }
  return REFUSALS.includes(response.status) ? { kind: 'refused' } : FAILED;
}

/**
 * The browser's order port: the draft goes to the same-origin `/api/store/orders`, which injects the host's store.
 * An answer that does not match its contract, or a call that throws, is a failure (logged): the cart is kept and
 * the buyer can try again.
 */
export function relayOrderPort(fetchImpl: typeof fetch): OrderSubmitPort {
  return {
    async post(draft: PublicOrderDraftInput): Promise<OrderPostAnswer> {
      try {
        const response = await fetchImpl(STOREFRONT_RELAY_PATHS.orders, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(draft),
        });
        const answer = await answerOf(response);
        if (answer.kind === 'failed') logOrderFailure('storefront.checkout.order_failed');
        return answer;
      } catch (error) {
        logOrderFailure('storefront.checkout.order_failed', error);
        return FAILED;
      }
    },
  };
}

import {
  orderQuoteMismatchSchema,
  orderQuoteUsedSchema,
  publicOrderAcceptedSchema,
  type PublicOrderDraftInput,
  publicOrderSpooledSchema,
  STOREFRONT_RELAY_PATHS,
} from '@cod/shared';
import type { OrderPostAnswer, OrderSubmitPort } from './order-submit.port';

/** The statuses of `POST /api/store/orders` the form tells apart. */
const ORDER_STATUS = {
  created: 201,
  spooled: 202,
  badRequest: 400,
  conflict: 409,
  unprocessable: 422,
  tooManyRequests: 429,
} as const;
const REFUSALS: readonly number[] = [ORDER_STATUS.badRequest, ORDER_STATUS.unprocessable];
/** A `Retry-After` the form reads: whole seconds, as the relay passes them on. */
const RETRY_AFTER_SECONDS = /^[1-9][0-9]*$/;

const FAILED: OrderPostAnswer = { kind: 'failed' };

function logOrderFailure(event: string, error?: unknown): void {
  const errorClass = error === undefined ? undefined : error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
}

function retryAfterOf(response: Response): number | null {
  const value = response.headers.get('retry-after') ?? '';
  return RETRY_AFTER_SECONDS.test(value) ? Number(value) : null;
}

async function successOf(response: Response): Promise<OrderPostAnswer> {
  const body: unknown = await response.json();
  if (response.status === ORDER_STATUS.spooled) {
    return publicOrderSpooledSchema.safeParse(body).success ? { kind: 'spooled' } : FAILED;
  }
  if (response.status !== ORDER_STATUS.created) return FAILED;
  const accepted = publicOrderAcceptedSchema.safeParse(body);
  return accepted.success ? { kind: 'accepted', accepted: accepted.data } : FAILED;
}

/** The answer's `Date` header when it reads as a time, so the 409 quote's token age is measured on the server clock. */
function serverDateOf(response: Response): string | null {
  const value = response.headers.get('date');
  return value !== null && Number.isFinite(Date.parse(value)) ? value : null;
}

async function conflictOf(response: Response): Promise<OrderPostAnswer> {
  const body: unknown = await response.json();
  if (orderQuoteUsedSchema.safeParse(body).success) return { kind: 'quote_used' };
  const mismatch = orderQuoteMismatchSchema.safeParse(body);
  if (!mismatch.success) return FAILED;
  return { kind: 'mismatch', quote: mismatch.data.quote, serverDate: serverDateOf(response) };
}

async function answerOf(response: Response): Promise<OrderPostAnswer> {
  if (response.ok) return await successOf(response);
  if (response.status === ORDER_STATUS.conflict) return await conflictOf(response);
  if (response.status === ORDER_STATUS.tooManyRequests) {
    return { kind: 'throttled', retryAfterSeconds: retryAfterOf(response) };
  }
  return REFUSALS.includes(response.status) ? { kind: 'refused' } : FAILED;
}

/**
 * The browser's order port: the draft goes to the same-origin `/api/store/orders`, which injects the host's store.
 * An answer that does not match its contract, the gate's 403 included (D3427), or a call that throws, is a failure
 * (logged): the cart is kept and the buyer can try again.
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

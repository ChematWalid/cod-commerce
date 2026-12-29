import { GENERIC_ERROR_MESSAGE_ID } from '../../model/api-error';
import type { PricingView } from './pricing';

/** The server's code for "the total is not the one you saw": the page asks again before placing. */
export const TOTAL_CHANGED_MESSAGE_ID = 'order-ops.order-total-changed';

/** The exchange's words for the same refusal: its total or its credit moved. */
export const EXCHANGE_AMOUNTS_CHANGED_MESSAGE_ID = 'order-ops.exchange-amounts-changed';

/** One attempt to place: its idempotency key and the body the key stands for. */
export interface Attempt {
  readonly key: string;
  readonly body: string;
}

/** The attempt for `body`: the held one while the body is the same (a double press), else one with a new key. */
export const attemptOf = (held: Attempt | null, body: string, newKey: () => string): Attempt =>
  held?.body === body ? held : { key: newKey(), body };

/** What a refused submit means for the next attempt. */
export interface RefusalOutcome {
  /** The server named a code: nothing was placed, so the form is priced again and the next attempt has a new key. */
  readonly startsAgain: boolean;
  /** The total moved: the page prices again and asks the agent to confirm the new total. */
  readonly asksAgain: boolean;
}

/** A failure with no code (the network) keeps the key, so a retry of the same request places one order. */
export const refusalOutcomeOf = (messageId: string): RefusalOutcome => ({
  startsAgain: messageId !== GENERIC_ERROR_MESSAGE_ID,
  asksAgain: messageId === TOTAL_CHANGED_MESSAGE_ID,
});

/** The sentence about the last price and the one about the last save; the same refusal is said once. */
export function noticeIdsOf(
  { deliveryPriced, errorId }: Pick<PricingView, 'deliveryPriced' | 'errorId'>,
  refusalId: string | null,
): Readonly<Record<'pricing' | 'refusal', string | null>> {
  const pricing = errorId ?? (deliveryPriced ? null : 'order-ops.form-delivery-unavailable');
  return {
    pricing: pricing === refusalId ? null : pricing,
    refusal: refusalId === TOTAL_CHANGED_MESSAGE_ID ? null : refusalId,
  };
}

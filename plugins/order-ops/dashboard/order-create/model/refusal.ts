import { GENERIC_ERROR_MESSAGE_ID } from '../../model/api-error';

/** The server's code for "the total is not the one you saw": the page asks again before placing. */
export const TOTAL_CHANGED_MESSAGE_ID = 'order-ops.order-total-changed';

/** What a refused submit means for the next attempt. */
export interface RefusalOutcome {
  /** The server named a code, so nothing was placed and the next attempt is a new request with a new key. */
  readonly freshKey: boolean;
  /** The total moved: the page prices again and asks the agent to confirm the new total. */
  readonly asksAgain: boolean;
}

/** A failure with no code (the network) keeps the key, so a retry of the same request places one order. */
export const refusalOutcomeOf = (messageId: string): RefusalOutcome => ({
  freshKey: messageId !== GENERIC_ERROR_MESSAGE_ID,
  asksAgain: messageId === TOTAL_CHANGED_MESSAGE_ID,
});

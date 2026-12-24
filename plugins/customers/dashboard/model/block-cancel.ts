import { type CancelOrderRequest, toSnowflake } from '@cod/shared';
import type { BlockDialogModel } from './block-dialog';

/** The select's "no reason" value, offered when none is required. */
export const NO_CANCEL_REASON = 'none';

/** What the merchant picked for the orders a block cancels. */
export interface CancelChoice {
  readonly reasonId: string;
  readonly note: string;
}

export const NO_CHOICE: CancelChoice = { reasonId: NO_CANCEL_REASON, note: '' };

/**
 * The reason and note to send with the cancels, or null while a required reason, or the note its reason asks for, is
 * missing. The server checks the same before it bans.
 */
export function cancelRequestOf(
  { reasonRequired, cancelReasons }: Pick<BlockDialogModel, 'reasonRequired' | 'cancelReasons'>,
  choice: CancelChoice,
): CancelOrderRequest | null {
  const chosen = cancelReasons.find((reason) => reason.id === choice.reasonId);
  if (chosen === undefined) return reasonRequired ? null : {};
  const cancelReasonId = toSnowflake(chosen.id);
  if (!chosen.askForNote) return { cancelReasonId };
  const note = choice.note.trim();
  return note === '' ? null : { cancelReasonId, note };
}

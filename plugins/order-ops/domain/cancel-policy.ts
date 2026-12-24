import type { OrderActorKind } from '@cod/shared';
import { BLOCK_CANCEL_NOTE, NO_REASON_GIVEN } from './constants';
import {
  CancelNoteRequiredError,
  CancelReasonArchivedError,
  CancelReasonRequiredError,
  CancelReasonUnknownError,
} from './errors';

/** What the cancel policy needs to know of a stored cancel reason. */
export interface CancelReasonFacts {
  readonly archived: boolean;
  readonly askForNote: boolean;
}

/** A cancel request and the business settings it is checked against. */
export interface CancelRequestFacts {
  /** The business's "require a cancel reason" setting. */
  readonly requireReason: boolean;
  /** Whether the business has any cancel reason at all. */
  readonly reasonsConfigured: boolean;
  /** The reason id the caller chose, if any. */
  readonly reasonId: string | undefined;
  /** The business's reason with that id; `null` when it has none (foreign or unknown id). */
  readonly reason: CancelReasonFacts | null;
  readonly note: string | undefined;
}

/** Who cancels: a staff cancel, or a customer block's (D4705). The reason policy is the same for both (issue 619). */
export interface CancelMode {
  readonly source: OrderActorKind;
  /** Added to the stored note, after the policy checked the caller's own. */
  readonly mark?: string;
}

/** A merchant's cancel from the order actions. */
export const STAFF_CANCEL: CancelMode = { source: 'staff' };
/** A customer block's cancel of the buyer's unshipped orders, recorded as the platform's and noted as such. */
export const BLOCK_CANCEL: CancelMode = { source: 'system', mark: BLOCK_CANCEL_NOTE };

/** True when the cancel must name a reason: the business has some and requires one. */
const isReasonRequired = (request: CancelRequestFacts): boolean => request.reasonsConfigured && request.requireReason;

/** The reason a cancel records: the chosen one, or {@link NO_REASON_GIVEN}. */
export type CancelReasonOutcome = { readonly reasonId: string } | typeof NO_REASON_GIVEN;

/**
 * The reason a cancel records (second-pass.md "Status settings"). A business without reasons cancels at once, even
 * with "require a reason" on: there is nothing to choose.
 *
 * @throws {CancelReasonRequiredError} reasons exist, one is required and none is chosen.
 * @throws {CancelReasonUnknownError} the chosen id is not one of the business's reasons.
 * @throws {CancelReasonArchivedError} the chosen reason is archived.
 * @throws {CancelNoteRequiredError} the chosen reason asks for a note and the note is blank.
 */
export function cancelReasonOf(request: CancelRequestFacts): CancelReasonOutcome {
  const { reasonId, reason } = request;
  if (reasonId === undefined) {
    if (isReasonRequired(request)) throw new CancelReasonRequiredError();
    return NO_REASON_GIVEN;
  }
  if (reason === null) throw new CancelReasonUnknownError();
  if (reason.archived) throw new CancelReasonArchivedError();
  if (reason.askForNote && (request.note ?? '').trim() === '') throw new CancelNoteRequiredError();
  return { reasonId };
}

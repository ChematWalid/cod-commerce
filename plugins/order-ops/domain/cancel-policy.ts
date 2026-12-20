import type { OrderActorKind } from '@cod/shared';
import { NO_REASON_GIVEN } from './constants';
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

/**
 * Who cancels and whether "require a cancel reason" applies: a staff cancel, or a customer block's (D4705), which
 * cancels many orders at once and cannot ask a reason per order. A mode is an argument of the use case, never a field
 * of the REST body, so no request can waive the policy.
 */
export interface CancelMode {
  readonly reasonWaived: boolean;
  readonly source: OrderActorKind;
}

/** A merchant's cancel from the order actions. */
export const STAFF_CANCEL: CancelMode = { reasonWaived: false, source: 'staff' };
/** A customer block's cancel of the buyer's unshipped orders, recorded as the platform's. */
export const BLOCK_CANCEL: CancelMode = { reasonWaived: true, source: 'system' };

/** True when the cancel must name a reason: the business has some, requires one, and `mode` does not waive it. */
const isReasonRequired = (request: CancelRequestFacts, mode: CancelMode): boolean =>
  request.reasonsConfigured && request.requireReason && !mode.reasonWaived;

/** The reason a cancel records: the chosen one, or {@link NO_REASON_GIVEN}. */
export type CancelReasonOutcome = { readonly reasonId: string } | typeof NO_REASON_GIVEN;

/**
 * The reason a cancel records (second-pass.md "Status settings"). A business without reasons cancels at once, even
 * with "require a reason" on: there is nothing to choose; so does a block's cancel (`mode`).
 *
 * @throws {CancelReasonRequiredError} reasons exist, one is required and none is chosen.
 * @throws {CancelReasonUnknownError} the chosen id is not one of the business's reasons.
 * @throws {CancelReasonArchivedError} the chosen reason is archived.
 * @throws {CancelNoteRequiredError} the chosen reason asks for a note and the note is blank.
 */
export function cancelReasonOf(request: CancelRequestFacts, mode: CancelMode = STAFF_CANCEL): CancelReasonOutcome {
  const { reasonId, reason } = request;
  if (reasonId === undefined) {
    if (isReasonRequired(request, mode)) throw new CancelReasonRequiredError();
    return NO_REASON_GIVEN;
  }
  if (reason === null) throw new CancelReasonUnknownError();
  if (reason.archived) throw new CancelReasonArchivedError();
  if (reason.askForNote && (request.note ?? '').trim() === '') throw new CancelNoteRequiredError();
  return { reasonId };
}

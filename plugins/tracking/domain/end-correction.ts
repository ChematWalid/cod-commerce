import {
  type CorrectedParcelEnd,
  type EndCorrectionRight,
  isParcelEnd,
  type ParcelEnd,
  type ParcelEventSource,
} from '@cod/shared';
import { type HandMoves, unheardOf } from './hand-moves';
import type { ParcelHistoryRow, TrackedParcel } from './ports/apply-parcel-event.port';
import type { RecordedEnd } from './ports/parcel-ends.port';

/** What a member asks: `endId` is the end they saw, and `reverseReturnIds` the returns they agree to undo. */
export interface AskedCorrection {
  readonly codOrderId: string;
  readonly endId: string;
  readonly to: CorrectedParcelEnd;
  readonly reason: string | null;
  readonly lostAt: Date | null;
  readonly reverseReturnIds: readonly string[];
  readonly actorId: number | null;
}

/** Whether a member may correct the end: a carrier's own only once it says otherwise or reports nothing more (D6133). */
export function correctionRightOf(
  { source }: { readonly source: ParcelEventSource },
  {
    disputedAt,
    checksStoppedAt,
    carrierDeletedAt,
  }: Pick<TrackedParcel, 'disputedAt' | 'checksStoppedAt' | 'carrierDeletedAt'>,
  carrier: HandMoves | null,
): EndCorrectionRight | null {
  if (source === 'staff' || disputedAt !== null) return 'free';
  return checksStoppedAt !== null || unheardOf(carrier, carrierDeletedAt) !== null ? 'with-reason' : null;
}

const isEnding =
  ({ end, source, endedAt }: Pick<RecordedEnd, 'end' | 'source' | 'endedAt'>) =>
  (row: ParcelHistoryRow): boolean =>
    row.status === end && row.source === source && row.occurredAt.getTime() === endedAt.getTime();

/** Since when the parcel was at the stage before `end`, as its history tells. */
export function sinceBefore(
  end: Pick<RecordedEnd, 'end' | 'source' | 'endedAt' | 'stageBefore'>,
  inOrderHeard: readonly ParcelHistoryRow[],
  dispatchedAt: Date | null,
): Date {
  const stages = inOrderHeard.filter(({ kind }) => kind === 'status');
  const position = stages.findLastIndex(isEnding(end));
  const before = position === -1 ? stages : stages.slice(0, position);
  return before.findLast(({ status }) => status === end.stageBefore)?.occurredAt ?? dispatchedAt ?? end.endedAt;
}

export const parcelEndOf = (to: CorrectedParcelEnd): ParcelEnd | null =>
  to !== 'on_the_way' && isParcelEnd(to) ? to : null;

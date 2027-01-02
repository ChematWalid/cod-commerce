import {
  BUSINESS_TIME_ZONE,
  type CorrectedParcelEnd,
  dayOf,
  daysAfter,
  type EndCorrectionRight,
  isParcelEnd,
  type ParcelEnd,
} from '@cod/shared';
import { type HandMoves, unheardOf } from './hand-moves';
import type { ParcelHistoryRow, TrackedParcel } from './ports/apply-parcel-event.port';
import type { RecordedEnd } from './ports/parcel-ends.port';

export interface AskedCorrection {
  readonly codOrderId: string;
  readonly endId: string;
  readonly to: CorrectedParcelEnd;
  readonly reason: string | null;
  readonly lostAt: Date | null;
  readonly reverseReturnIds: readonly string[];
  readonly actorId: number | null;
}

export interface Silence {
  readonly days: number;
  readonly now: Date;
}

export type CorrectableParcel = Pick<TrackedParcel, 'disputedAt' | 'lastReportedAt' | 'carrierDeletedAt'> & {
  readonly wasPartlyAccepted: boolean;
};

export interface CorrectionRule {
  readonly right: EndCorrectionRight | null;
  readonly possibleFrom: string | null;
}

export function correctionRuleOf(
  { source, endedAt }: Pick<RecordedEnd, 'source' | 'endedAt'>,
  parcel: CorrectableParcel,
  carrier: HandMoves | null,
  { days, now }: Silence,
): CorrectionRule {
  if (source === 'staff' || parcel.disputedAt !== null) return { right: 'free', possibleFrom: null };
  const withReason = { right: 'with-reason', possibleFrom: null } as const;
  if (parcel.wasPartlyAccepted || unheardOf(carrier, parcel.carrierDeletedAt) !== null) return withReason;
  const possibleFrom = daysAfter(dayOf(parcel.lastReportedAt ?? endedAt, BUSINESS_TIME_ZONE), days);
  return dayOf(now, BUSINESS_TIME_ZONE) >= possibleFrom ? withReason : { right: null, possibleFrom };
}

const isEnding =
  ({ end, source, endedAt }: Pick<RecordedEnd, 'end' | 'source' | 'endedAt'>) =>
  (row: ParcelHistoryRow): boolean =>
    row.status === end && row.source === source && row.occurredAt.getTime() === endedAt.getTime();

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

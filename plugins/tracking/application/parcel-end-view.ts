import { isParcelEnd, type ParcelEndCorrectionView, type ParcelEndView, type TrackingRow } from '@cod/shared';
import { correctionRuleOf } from '../domain/end-correction';
import type { TrackedEnds, TrackedOrder, TrackingGrants } from '../domain/ports/tracking-reads.port';

export function endViewOf(
  { row, parcel, capabilities }: TrackedOrder,
  { end, countedSince, silence }: TrackedEnds,
  { correctEnd, markLost }: TrackingGrants,
): ParcelEndView | null {
  if (end === null || parcel === null) return null;
  const saysOtherwise = parcel.disputedAt !== null;
  const isExpected = row.isPartlyAccepted === true;
  const { right, possibleFrom } = correctionRuleOf(end, parcel, capabilities, silence);
  return {
    id: end.id,
    end: end.end,
    stageBefore: end.stageBefore,
    endedAt: end.endedAt.toISOString(),
    source: end.source,
    reason: end.reason,
    isDisputed: saysOtherwise && !isExpected,
    ...(saysOtherwise && isExpected ? { isRefusedPartReported: true } : {}),
    correction: correctEnd ? right : null,
    correctableFrom: correctEnd ? possibleFrom : null,
    mayBeLost: markLost,
    countedSince,
  };
}

export const endRepeated = ({
  row: { trackingStatus },
  parcel,
}: Pick<TrackedOrder, 'parcel'> & { readonly row: Pick<TrackingRow, 'trackingStatus'> }): boolean =>
  trackingStatus !== null && !isParcelEnd(trackingStatus) && (parcel?.disputedAt ?? null) !== null;

export const correctionViewsOf = ({ corrections }: TrackedEnds): ParcelEndCorrectionView[] =>
  corrections.map(({ from, to, correctedAt, source, by, note, countedSince }) => ({
    ...{ from, to, source, by, note, countedSince },
    correctedAt: correctedAt.toISOString(),
  }));

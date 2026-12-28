import type { ParcelEndCorrectionView, ParcelEndView } from '@cod/shared';
import { correctionRightOf } from '../domain/end-correction';
import type { TrackedEnds, TrackedOrder, TrackingGrants } from '../domain/ports/tracking-reads.port';

export function endViewOf(
  { parcel, capabilities }: TrackedOrder,
  { end, countedSince }: TrackedEnds,
  { correctEnd, markLost }: TrackingGrants,
): ParcelEndView | null {
  if (end === null || parcel === null) return null;
  return {
    id: end.id,
    end: end.end,
    endedAt: end.endedAt.toISOString(),
    source: end.source,
    reason: end.reason,
    isDisputed: parcel.disputedAt !== null,
    correction: correctEnd ? correctionRightOf(end, parcel, capabilities) : null,
    mayBeLost: markLost,
    countedSince,
  };
}

export const correctionViewsOf = ({ corrections }: TrackedEnds): ParcelEndCorrectionView[] =>
  corrections.map(({ from, to, correctedAt, source, by, note, countedSince }) => ({
    ...{ from, to, source, by, note, countedSince },
    correctedAt: correctedAt.toISOString(),
  }));

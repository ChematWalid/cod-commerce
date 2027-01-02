import { isParcelEnd } from '@cod/shared';
import { STAGE_AT_DISPATCH } from './constants';
import type { TrackedParcel } from './ports/apply-parcel-event.port';
import type { HeardRow, NewParcelEnd } from './ports/parcel-ends.port';

export function endFromHistory(
  { id, storeId, codOrderId, trackingStatus }: TrackedParcel,
  inOrderHeard: readonly HeardRow[],
): NewParcelEnd | null {
  if (trackingStatus === null || !isParcelEnd(trackingStatus)) return null;
  const stages = inOrderHeard.filter(({ kind, status }) => kind === 'status' && status !== null);
  const position = stages.findIndex(({ status }) => status === trackingStatus);
  const ending = stages[position];
  if (ending === undefined) return null;
  const { occurredAt: endedAt, recordedAt, source, rawStatus, actorId } = ending;
  const stageBefore = stages[position - 1]?.status ?? STAGE_AT_DISPATCH;
  return {
    parcelId: id,
    storeId,
    codOrderId,
    end: trackingStatus,
    endedAt,
    recordedAt,
    source,
    rawStatus,
    actorId,
    reason: null,
    stageBefore,
  };
}

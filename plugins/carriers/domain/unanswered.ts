import type { CarrierAdapter } from '@cod/shared';
import { OUTDATED_DETAIL } from './constants';
import type { ParcelRecord } from './parcel';

type Told = Pick<ParcelRecord, 'reference' | 'state' | 'callStartedAt'>;

/** Whether asking the carrier again under the same reference cannot make a second parcel (B1). */
export const canAskAgain = (adapter: Pick<CarrierAdapter, 'findParcel' | 'capabilities'> | undefined): boolean =>
  adapter !== undefined && (adapter.findParcel !== undefined || adapter.capabilities.idempotentReference);

/**
 * The newest of an order's parcels (newest first) that the carrier may already have: it failed with its call still
 * marked. A later parcel under the same reference has the last word on it.
 */
export function unansweredOf<P extends Told>(parcels: readonly P[]): P | undefined {
  const told = new Set<string>();
  return parcels.find(({ reference, state, callStartedAt }) => {
    const last = !told.has(reference);
    told.add(reference);
    return last && state === 'failed' && callStartedAt !== null;
  });
}

/**
 * Whether a new dispatch through `adapter` and `accountId` may go on under the unanswered parcel's reference. Not once
 * the carrier's copy is known to be an older version of the order: only a new parcel can replace that one.
 */
export const canReuse = (
  unanswered: Pick<ParcelRecord, 'carrierAccountId' | 'reasonDetail'>,
  accountId: string,
  adapter: CarrierAdapter | undefined,
): boolean =>
  unanswered.carrierAccountId === accountId && unanswered.reasonDetail !== OUTDATED_DETAIL && canAskAgain(adapter);

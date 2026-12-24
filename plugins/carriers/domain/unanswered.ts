import type { CarrierAdapter } from '@cod/shared';
import { OUTDATED_DETAIL } from './constants';
import { loginStampOf } from './login-stamp';
import { isLiveParcel, type ParcelRecord } from './parcel';
import type { CarrierAccountRecord } from './ports/account-store.port';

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
 * Whether a parcel found at the carrier may become its order's parcel: it is unanswered, the order has none that is
 * live, and no later one reused its reference. `ofOrder` is every parcel of the order, newest first.
 */
export const mayBeTakenOver = (
  parcel: Pick<ParcelRecord, 'id' | 'reference' | 'state' | 'callStartedAt' | 'trackingNumber'>,
  ofOrder: readonly Pick<ParcelRecord, 'id' | 'reference' | 'state'>[],
): boolean =>
  parcel.state === 'failed' &&
  parcel.callStartedAt !== null &&
  parcel.trackingNumber === null &&
  !ofOrder.some(isLiveParcel) &&
  ofOrder.find(({ reference }) => reference === parcel.reference)?.id === parcel.id;

/**
 * Whether a new dispatch through `adapter` and `account` may go on under the unanswered parcel's reference. Not with
 * another login, which cannot see that parcel, nor once the carrier's copy is known to be an older version of the
 * order: only a new parcel can replace that one.
 */
export const canReuse = (
  unanswered: Pick<ParcelRecord, 'carrierAccountId' | 'reasonDetail' | 'loginStamp'>,
  account: Pick<CarrierAccountRecord, 'id' | 'credentialsVersion' | 'config'>,
  adapter: CarrierAdapter | undefined,
): boolean =>
  unanswered.carrierAccountId === account.id &&
  unanswered.loginStamp === loginStampOf(account) &&
  unanswered.reasonDetail !== OUTDATED_DETAIL &&
  canAskAgain(adapter);

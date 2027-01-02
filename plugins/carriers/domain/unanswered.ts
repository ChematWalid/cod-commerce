import type { CarrierAdapter } from '@cod/shared';
import { OUTDATED_DETAIL } from './constants';
import { loginStampOf } from './login-stamp';
import type { ParcelRecord } from './parcel';
import type { CarrierAccountRecord } from './ports/account-store.port';

type Called = Pick<
  ParcelRecord,
  'id' | 'reference' | 'state' | 'callStartedAt' | 'trackingNumber' | 'ownOrderId' | 'handledAt'
>;
type Told = Called & Pick<ParcelRecord, 'foundNumber' | 'neverSentAt'>;

export const canAskAgain = (adapter: Pick<CarrierAdapter, 'findParcel' | 'capabilities'> | undefined): boolean =>
  adapter !== undefined && (adapter.findParcel !== undefined || adapter.capabilities.idempotentReference);

export const provesNotFound = (
  { capabilities: { notFoundIsProof } }: Pick<CarrierAdapter, 'capabilities'>,
  { isExchange }: { readonly isExchange: boolean },
): boolean => notFoundIsProof === 'every-parcel' || (notFoundIsProof === 'all-but-exchanges' && !isExchange);

export const neverMakesASecond = (
  adapter: Pick<CarrierAdapter, 'capabilities'> | undefined,
  parcel: { readonly isExchange: boolean },
): boolean => adapter !== undefined && (adapter.capabilities.idempotentReference || provesNotFound(adapter, parcel));

export const isSettled = ({
  trackingNumber,
  ownOrderId,
  handledAt,
}: Pick<ParcelRecord, 'trackingNumber' | 'ownOrderId' | 'handledAt'>): boolean =>
  trackingNumber !== null || ownOrderId !== null || handledAt !== null;

const isUnconfirmed = (parcel: Called): boolean =>
  parcel.state === 'failed' && parcel.callStartedAt !== null && !isSettled(parcel);

export const unconfirmedOf = <P extends Called>(newestFirst: readonly P[]): readonly P[] =>
  newestFirst.filter(
    (parcel) =>
      isUnconfirmed(parcel) && newestFirst.find(({ reference }) => reference === parcel.reference)?.id === parcel.id,
  );

export const holdingUnitsOf = <P extends Told>(newestFirst: readonly P[]): readonly P[] =>
  unconfirmedOf(newestFirst).filter(({ neverSentAt }) => neverSentAt === null);

export const inDoubtOf = <P extends Told>(newestFirst: readonly P[]): readonly P[] =>
  holdingUnitsOf(newestFirst).filter(({ foundNumber }) => foundNumber === null);

export const notAdoptedOf = <P extends Told>(newestFirst: readonly P[]): readonly P[] =>
  unconfirmedOf(newestFirst).filter(({ foundNumber }) => foundNumber !== null);

/** The newest of an order's parcels (newest first) that the carrier may have without the order following it. */
export const unansweredOf = <P extends Told>(newestFirst: readonly P[]): P | undefined =>
  unconfirmedOf(newestFirst).find(({ foundNumber, neverSentAt }) => foundNumber !== null || neverSentAt === null);

export const canReuse = (
  unanswered: Pick<ParcelRecord, 'carrierAccountId' | 'reasonDetail' | 'loginStamp' | 'foundNumber'>,
  account: Pick<CarrierAccountRecord, 'id' | 'credentialsVersion' | 'config'>,
  adapter: CarrierAdapter | undefined,
): boolean =>
  unanswered.foundNumber === null &&
  unanswered.carrierAccountId === account.id &&
  unanswered.loginStamp === loginStampOf(account) &&
  unanswered.reasonDetail !== OUTDATED_DETAIL &&
  canAskAgain(adapter);

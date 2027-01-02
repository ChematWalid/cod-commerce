import type { DispatchBatchResult, DispatchFailure, DispatchReason, Snowflake } from '@cod/shared';
import type { ParcelRecord } from './parcel';

/** The reasons that have a list of their own in a batch result. */
const LISTED = [
  'wrongPhone',
  'provinceUnavailable',
  'townUnavailable',
  'stockShort',
  'locationShort',
  'carrierAuthFailed',
  'carrierRateLimited',
  'senderBalanceRequired',
] as const satisfies readonly DispatchReason[];

type Settled = Pick<ParcelRecord, 'codOrderId' | 'state' | 'reason' | 'reasonDetail' | 'trackingStatus'>;

/** A batch and what came of it: what the POST refused, and the parcels it lists. */
export interface BatchFacts {
  readonly id: string;
  readonly preflightFailures: readonly DispatchFailure[];
  readonly parcels: readonly Settled[];
}

const idOf = ({ codOrderId }: Pick<Settled, 'codOrderId'>): Snowflake => codOrderId as Snowflake;

const failureOf = (parcel: Settled): DispatchFailure => ({
  codOrderId: idOf(parcel),
  // A failed parcel always has a reason; the column is nullable for the others.
  reason: parcel.reason ?? 'carrierRejected',
  detail: parcel.reasonDetail,
});

/** The per-order result of a batch (D5109), only for the orders `isVisible` keeps. */
export function batchResultOf(
  { id, preflightFailures, parcels }: BatchFacts,
  isVisible: (codOrderId: string) => boolean,
): DispatchBatchResult {
  const seen = parcels.filter(({ codOrderId }) => isVisible(codOrderId));
  const failures = [...preflightFailures, ...seen.filter(({ state }) => state === 'failed').map(failureOf)].filter(
    ({ codOrderId }) => isVisible(codOrderId),
  );
  const dispatched = seen.filter(({ state }) => state === 'dispatched');
  const listOf = (reason: DispatchReason) =>
    failures.filter((failure) => failure.reason === reason).map(({ codOrderId }) => codOrderId);
  const lists = Object.fromEntries(LISTED.map((reason) => [reason, listOf(reason)])) as Record<
    (typeof LISTED)[number],
    Snowflake[]
  >;
  return {
    dispatchBatchId: id as Snowflake,
    dispatchedOrders: dispatched.map(idOf),
    nonDispatchedOrders: failures.map(({ codOrderId }) => codOrderId),
    ...lists,
    validationQueued: dispatched.filter(({ trackingStatus }) => trackingStatus === 'awaiting-validation').map(idOf),
    failureReasons: failures,
    pending: seen.filter(({ state }) => state === 'dispatching').map(idOf),
  };
}

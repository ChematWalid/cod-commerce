import type { ParcelActionKind, ParcelActionStatus, ParcelStatusEvent } from '@cod/shared';

/** What the carrier answered for one parcel, by what it was asked. */
export interface ParcelActionOutcomes {
  /** False when it refuses to cancel. */
  readonly undispatch: boolean;
  /** Whether the parcel is validated now. */
  readonly validate: boolean;
  /** The events it has of the parcel. */
  readonly refresh: readonly ParcelStatusEvent[];
}
export type ParcelActionOutcome = ParcelActionOutcomes[ParcelActionKind];

/**
 * What is saved of an answer: the fields that applying it again needs, whatever else the adapter gave. Never a driver's
 * phone number, so an event applied only by a later run shows none.
 */
export function savedOutcomeOf(outcome: ParcelActionOutcome): ParcelActionOutcome {
  if (typeof outcome === 'boolean') return outcome;
  return outcome.map(({ trackingNumber, status, rawStatus, occurredAt, eventKey, note }) => ({
    ...{ trackingNumber, status, rawStatus, occurredAt, eventKey },
    ...(note === undefined ? {} : { note }),
  }));
}

/** How an action ends; `code` says why it is not `done`. */
export interface ParcelActionEnd {
  readonly status: Exclude<ParcelActionStatus, 'open'>;
  readonly code?: string;
}

/** An action as stored: one thing asked of the carrier for one parcel (D5206). */
export interface ParcelActionRecord {
  readonly id: string;
  readonly storeId: string;
  readonly batchId: string;
  /** The actions one job runs share it: a cancel has its own, the rest of a batch as many as one call takes. */
  readonly groupId: string;
  readonly parcelId: string;
  readonly carrierAccountId: string;
  readonly kind: ParcelActionKind;
  readonly status: ParcelActionStatus;
  readonly code: string | null;
  /** Runs started: until the carrier answered, then counted again for the runs that settle its answer. */
  readonly attempts: number;
  readonly claimedUntil: Date | null;
  readonly nextAttemptAt: Date | null;
  /** Kept from the answer until the action settles, so that settling again asks the carrier nothing. */
  readonly carrierOutcome: ParcelActionOutcome | null;
  readonly requestedById: string | null;
  readonly createdAt: Date;
  readonly settledAt: Date | null;
}

export type NewParcelAction = Pick<
  ParcelActionRecord,
  'id' | 'storeId' | 'batchId' | 'groupId' | 'parcelId' | 'carrierAccountId' | 'kind' | 'requestedById'
>;

export type ParcelActionPatch = Partial<
  Pick<
    ParcelActionRecord,
    'status' | 'code' | 'attempts' | 'claimedUntil' | 'nextAttemptAt' | 'carrierOutcome' | 'settledAt'
  >
>;

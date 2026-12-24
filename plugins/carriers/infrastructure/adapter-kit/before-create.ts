import {
  CarrierAnswerTooLargeError,
  CarrierNoAnswerError,
  CarrierUnavailableError,
  type ParcelOutcome,
  type ParcelRejection,
} from '@cod/shared';
import { LOOKUP_MAX_WAIT_MS } from '../../domain/adapter-kit';
import { type CarrierApi, isAboutAccount } from './carrier-api';

/** The outcome of a parcel that surely was not made. */
export type RejectedParcel = Extract<ParcelOutcome, { kind: 'rejected' }>;

/** Refuses one parcel; `detail` is a code of ours, since the carrier's own words may quote the buyer. */
export const rejectedParcel = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): RejectedParcel => ({ kind: 'rejected', reference, reason, detail });

/** The carrier could not be reached or stayed silent. One that says more than we read is up, and would say it again. */
const isOutage = (error: unknown): boolean =>
  error instanceof CarrierUnavailableError ||
  (error instanceof CarrierNoAnswerError && !(error instanceof CarrierAnswerTooLargeError));

/**
 * What `read` finds at the carrier before a parcel is asked for. Null, reported, when asking again would not help: an
 * answer nobody can read, or a fault of our own.
 *
 * `read` must change nothing at the carrier, and nothing that may have made a parcel may be out in the same call: an
 * outage is thrown as `notSent`, after which the parcel is sent again (issue 716).
 *
 * @throws {CarrierUnavailableError} with `notSent` when the carrier is down or silent.
 * @throws {CarrierAuthError} or {CarrierRateLimitedError} as they come.
 */
export async function beforeCreate<T>(
  api: Pick<CarrierApi, 'report' | 'isReported'>,
  read: () => Promise<T>,
): Promise<T | null> {
  try {
    return await inTime(read());
  } catch (error: unknown) {
    if (isAboutAccount(error)) throw error;
    if (isOutage(error) && !api.isReported(error)) throw new CarrierUnavailableError({ notSent: true });
    api.report(error, 'places');
    return null;
  }
}

/** A read given up on goes on alone and changes nothing; the create is only ever sent by the caller. */
async function inTime<T>(reading: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeUp = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new CarrierNoAnswerError());
    }, LOOKUP_MAX_WAIT_MS);
  });
  try {
    return await Promise.race([reading, timeUp]);
  } finally {
    clearTimeout(timer);
  }
}

import type { ParcelRef } from '@cod/shared';
import { loginStampOf } from './login-stamp';
import type { ParcelRecord } from './parcel';

/**
 * The parcel as its carrier is asked about it, by `account`.
 *
 * @throws {Error} for a parcel without a tracking number, which no carrier has confirmed.
 */
export function parcelRefOf(
  {
    id,
    reference,
    trackingNumber,
    carrierParcelId,
    loginStamp,
  }: Pick<ParcelRecord, 'id' | 'reference' | 'trackingNumber' | 'carrierParcelId' | 'loginStamp'>,
  account: Parameters<typeof loginStampOf>[0],
): ParcelRef {
  if (trackingNumber === null) throw new Error(`Parcel ${id} has no tracking number`);
  return { reference, trackingNumber, carrierParcelId, isSameLogin: loginStamp === loginStampOf(account) };
}

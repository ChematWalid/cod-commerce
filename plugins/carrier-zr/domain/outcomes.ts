import type { ParcelOutcome, ParcelRejection } from '@cod/shared';

/** The outcome of a parcel that certainly was not made. */
export const rejected = (
  reference: string,
  detail: string | null,
  reason: ParcelRejection['reason'] = 'carrierRejected',
): Extract<ParcelOutcome, { kind: 'rejected' }> => ({ kind: 'rejected', reference, reason, detail });

/** The outcome of a parcel the carrier has. */
export const accepted = (
  reference: string,
  { id, trackingNumber }: { readonly id: string | null; readonly trackingNumber: string },
  awaitingValidation: boolean,
): Extract<ParcelOutcome, { kind: 'accepted' }> => ({
  kind: 'accepted',
  reference,
  trackingNumber,
  carrierParcelId: id,
  awaitingValidation,
});

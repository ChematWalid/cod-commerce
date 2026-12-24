import type { ParcelOutcome } from '@cod/shared';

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

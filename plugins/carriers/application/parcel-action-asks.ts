import type { CarrierAccountView, CarrierAdapter, CarrierCall, ParcelActionKind, ParcelRef } from '@cod/shared';
import type { ParcelActionOutcome } from '../domain/parcel-action';

/** Asks one thing; answers what the carrier said of each parcel, by tracking number. */
type Ask = (
  adapter: CarrierAdapter,
  account: CarrierAccountView,
  parcels: readonly [ParcelRef, ...ParcelRef[]],
  call: CarrierCall,
) => Promise<(trackingNumber: string) => ParcelActionOutcome>;

/** The one call of each kind of action. An adapter that cannot do it reads as a refusal, never as done. */
export const PARCEL_ACTION_ASKS: Readonly<Record<ParcelActionKind, Ask>> = {
  // One parcel per job.
  undispatch: async (adapter, account, [parcel], call) => {
    const isCancelled = (await adapter.cancel?.(account, parcel, call)) ?? false;
    return () => isCancelled;
  },
  validate: async (adapter, account, parcels, call) => {
    const validated = new Set(await adapter.validate?.(account, parcels, call));
    return (trackingNumber) => validated.has(trackingNumber);
  },
  refresh: async (adapter, account, parcels, call) => {
    const events = (await adapter.getStatuses?.(account, parcels, call)) ?? [];
    return (trackingNumber) => events.filter((event) => event.trackingNumber === trackingNumber);
  },
};

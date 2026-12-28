import type { TenantScope } from '@cod/shared';

/** Whether a parcel of the order is being sent or was sent and not taken back; none is until a plugin registers it. */
export interface LiveParcels {
  hasLive(scope: TenantScope, codOrderId: string): Promise<boolean>;
}

/** What another plugin sees behind `LIVE_PARCEL_REGISTRAR`. */
export interface LiveParcelRegistrar {
  /** @throws Error when one is already registered. */
  register(parcels: LiveParcels): void;
}

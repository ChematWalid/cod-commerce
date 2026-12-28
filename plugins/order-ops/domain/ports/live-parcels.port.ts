import type { TenantScope } from '@cod/shared';

/** Whether a parcel of the order is being sent or was sent and not taken back; none is until a plugin registers it. */
export interface LiveParcels {
  hasLive(scope: TenantScope, codOrderId: string): Promise<boolean>;
}

export interface LiveParcelRegistrar {
  register(parcels: LiveParcels): void;
}

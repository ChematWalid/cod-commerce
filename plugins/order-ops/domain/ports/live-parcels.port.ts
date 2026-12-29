import type { TenantScope } from '@cod/shared';

/** Whether a parcel of the order is being sent or was sent and not taken back; none is until a plugin registers it. */
export interface LiveParcels {
  hasLive(scope: TenantScope, codOrderId: string): Promise<boolean>;
  /** Whether nobody knows yet if the carrier has a parcel of the order. */
  hasInDoubt(scope: TenantScope, codOrderId: string): Promise<boolean>;
  /** Like {@link hasInDoubt}, or the carrier was found to have it and the order does not follow it yet. */
  hasUnsettled(scope: TenantScope, codOrderId: string): Promise<boolean>;
  /** Whether an unsettled parcel of the order was sent with the units of this fulfilment. */
  mayHaveLeftWith(scope: TenantScope, codOrderId: string, fulfilmentId: string): Promise<boolean>;
}

/** A member's word, given with a cancel, that parcels of the order in doubt were never sent. */
export interface NeverSentParcels {
  lock(scope: TenantScope, parcelIds: readonly string[]): Promise<void>;
  /** Saves it for every parcel and answers what to report once committed; null when one is no longer in doubt. */
  settle(scope: TenantScope, codOrderId: string, parcelIds: readonly string[]): Promise<(() => void) | null>;
}

export interface LiveParcelRegistrar {
  register(parcels: LiveParcels, neverSent: NeverSentParcels): void;
}

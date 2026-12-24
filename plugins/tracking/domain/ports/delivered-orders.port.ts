import type { TenantScope } from '@cod/shared';
import type { TrackedParcel } from './apply-parcel-event.port';

/** The orders whose parcel was delivered while they stayed Confirmed. */
export interface DeliveredOrders {
  /** Takes the order's row lock. */
  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void>;
  /** True for a Delivered or Returned order. */
  ended(scope: TenantScope, parcel: TrackedParcel): Promise<boolean>;
  /**
   * Moves a Confirmed order to Delivered as the member and settles its cash, touching no stock: the hand-marked
   * fulfilment sold it. False when the order's fulfilments do not hold every unit as delivered.
   */
  close(scope: TenantScope, parcel: TrackedParcel, actorId: number | null): Promise<boolean>;
}

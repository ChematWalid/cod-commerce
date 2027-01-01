import { DoubtSettlement } from '@cod/plugin-carriers';
import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import { ORDER_DISPATCH, type OrderDispatchPort } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import type { UndispatchedOrders } from '../domain/ports/parcel-actions.port';
import { TrackedOrdersAdapter } from './tracked-orders.adapter';

@Injectable()
export class UndispatchedOrdersAdapter implements UndispatchedOrders {
  constructor(
    private readonly tracked: TrackedOrdersAdapter,
    @Inject(ORDER_DISPATCH) private readonly orders: OrderDispatchPort,
    private readonly rows: CodOrderTrackingWriter,
    private readonly doubts: DoubtSettlement,
  ) {}

  lock(scope: TenantScope, parcel: TrackedParcel): Promise<void> {
    return this.tracked.lock(scope, parcel);
  }

  ended(scope: TenantScope, parcel: TrackedParcel): Promise<boolean> {
    return this.tracked.ended(scope, parcel);
  }

  async undispatch(scope: TenantScope, parcel: TrackedParcel, requestedById: string | null): Promise<void> {
    const { codOrderId, storeId, fulfilmentId } = parcel;
    if (fulfilmentId !== null) {
      // eslint-disable-next-line cod-ids/no-numeric-id -- Vendure core id: an int4 column value, exact as a number
      const actorId = requestedById === null ? null : Number(requestedById);
      const actor = { actorKind: 'staff', actorId } as const;
      await this.orders.undispatch(scope, { codOrderId, storeId, fulfilmentId, actor });
    }
    await this.doubts.keepUnitsOffTheShelf(scope, parcel);
    await this.rows.clear(scope, codOrderId);
  }
}

import { SettingsActivityAdapter } from '@cod/plugin-order-ops';
import { ACTIVITY_ACTIONS, type TenantScope, toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { ParcelEndActivity, TrackedParcel } from '../domain/ports/apply-parcel-event.port';

/** What members say of a parcel's end, in the business's activity log: never their reason, which may name a buyer. */
@Injectable()
export class ParcelEndActivityAdapter implements ParcelEndActivity {
  constructor(private readonly activity: SettingsActivityAdapter) {}

  markedLost(scope: TenantScope, parcel: TrackedParcel): Promise<void> {
    return this.record(scope, parcel, 'Parcel marked lost');
  }

  corrected(scope: TenantScope, parcel: TrackedParcel): Promise<void> {
    return this.record(scope, parcel, 'Parcel end corrected');
  }

  private record(scope: TenantScope, { codOrderId, storeId }: TrackedParcel, summary: string): Promise<void> {
    const diff = { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['parcelEnd' as const] };
    return this.activity.recordOrder(scope, { action: ACTIVITY_ACTIONS.ORDER_UPDATED, summary, storeId, diff });
  }
}

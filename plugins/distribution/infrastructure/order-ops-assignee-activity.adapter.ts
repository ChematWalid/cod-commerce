import { SettingsActivityAdapter } from '@cod/plugin-order-ops';
import { ACTIVITY_ACTIONS, type TenantScope, toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AssigneeActivityLog } from '../domain/ports/assignee-activity.port';

/** What the row says: no name, the timeline row holds who to whom. */
const SUMMARY = 'Order assignee changed';

/** {@link AssigneeActivityLog} through order-ops' order activity rows (an order update on its store, D4416). */
@Injectable()
export class OrderOpsAssigneeActivity implements AssigneeActivityLog {
  constructor(private readonly activity: SettingsActivityAdapter) {}

  record(scope: TenantScope, { codOrderId, storeId }: { codOrderId: string; storeId: string }): Promise<void> {
    return this.activity.recordOrder(scope, {
      action: ACTIVITY_ACTIONS.ORDER_UPDATED,
      summary: SUMMARY,
      storeId,
      diff: { codOrderId: toSnowflake(codOrderId), from: null, to: null, changedFields: ['assigneeId'] },
    });
  }
}

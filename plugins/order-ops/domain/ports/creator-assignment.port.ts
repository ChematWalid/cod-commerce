import type { TenantScope } from '@cod/shared';

/** The order a merchant just placed from the dashboard, to be handed to them (D4412). */
export interface CreatedOrder {
  readonly codOrderId: string;
  readonly storeId: string;
}

/**
 * Hands a dashboard-created or duplicated order to its creator (D4412, in mode Nobody too), in the caller's
 * transaction, with one `creator` timeline row. A creator who is no member of the business (a platform superadmin)
 * gets nothing: distribution's consumer then picks as for any placed order.
 */
export interface CreatorAssignmentPort {
  assignCreator(scope: TenantScope, order: CreatedOrder): Promise<void>;
}

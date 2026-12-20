import type { AssignmentEventPayload, TenantScope } from '@cod/shared';

/** One `assignment` row of an order's timeline (D4404): the system's (no actor) or a staff member's. */
export interface AssignmentTimelineEntry {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly actorKind: 'system' | 'staff';
  /** The acting administrator, null for the system. */
  readonly actorId: number | null;
  readonly payload: AssignmentEventPayload;
}

/** Appends assignment rows to an order's timeline, in the caller's transaction. */
export interface AssignmentTimeline {
  append(scope: TenantScope, entry: AssignmentTimelineEntry): Promise<void>;
}

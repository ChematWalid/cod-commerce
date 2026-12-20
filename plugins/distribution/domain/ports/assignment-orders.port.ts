import type { CodOrderState, TenantScope } from '@cod/shared';
import type { OrderFacts } from '../rule-match';

/** One order as a pick reads it (D4409, D4415). Ids are decimal strings. */
export interface AssignmentOrderFacts extends OrderFacts {
  readonly codOrderId: string;
  readonly status: CodOrderState;
  readonly isSpam: boolean;
  readonly assigneeId: string | null;
  /** Null only for an order never assigned nor unassigned by hand (m10). */
  readonly assignedAt: Date | null;
  readonly hops: number;
  readonly flagged: boolean;
  readonly lastTouchedAt: Date | null;
  readonly createdAt: Date;
}

/** A change of an order's assignee; `assigneeId` null unassigns. */
export interface AssigneeChange {
  readonly assigneeId: string | null;
  readonly at: Date;
  /** A manual assign: hops back to 0 and the flag cleared (D4415). */
  readonly resetHops: boolean;
  /** The automatic path (m10): only a never-assigned order is written. */
  readonly onlyIfNeverAssigned: boolean;
}

/** What an assign did. */
export type AssignOutcome = 'assigned' | 'unchanged' | 'not-found';

/**
 * The orders of one business as distribution reads and writes their assignee (D4403); another business's order is
 * never found. Every call runs in the caller's transaction; a locked read and {@link assign} need one.
 */
export interface AssignmentOrders {
  factsOf(
    scope: TenantScope,
    codOrderId: string,
    options: { readonly lock: boolean },
  ): Promise<AssignmentOrderFacts | undefined>;
  /** Open orders (D4402) each of `administratorIds` holds; an id holding none counts 0. */
  openCountsByAssignee(scope: TenantScope, administratorIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
  assign(scope: TenantScope, codOrderId: string, change: AssigneeChange): Promise<AssignOutcome>;
}

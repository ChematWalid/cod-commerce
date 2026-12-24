import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CodOrderEntity } from './cod-order.entity';

/** A change of an order's assignee (D4403, D4416); `assigneeId` null unassigns. */
export interface CodOrderAssigneeChange {
  /** The administrator id, or null. Written as given: the caller checks it is an eligible member of the business. */
  readonly assigneeId: string | null;
  readonly at: Date;
  /** A manual assign: hops back to 0 and the flag cleared (D4415). */
  readonly resetHops: boolean;
  /** The automatic path (m10): only an order never assigned, nor unassigned by hand, is written. */
  readonly onlyIfNeverAssigned: boolean;
}

/** What an assign did: wrote the row, found it already as asked, or found no order of the business. */
export type CodOrderAssignOutcome = 'assigned' | 'unchanged' | 'not-found';

/** A reclaim's result for one order (D4415): moved or kept, both restart the clock (B3). */
export interface CodOrderReclaimMark {
  readonly assigneeId: string | null;
  readonly hops: number;
  readonly flagged: boolean;
  readonly at: Date;
}

type AssignmentRow = Pick<CodOrderEntity, 'id' | 'assigneeId' | 'assignedAt' | 'assignmentHops' | 'assignmentFlagged'>;

/**
 * True when `change` would leave `row` as it is: same assignee, already stamped, and nothing to reset. Unassigning an
 * order never assigned changes nothing either (#586): a stamp would take it out of the automatic path for good.
 */
function isUnchanged(row: AssignmentRow, change: CodOrderAssigneeChange): boolean {
  if (row.assigneeId !== change.assigneeId) return false;
  if (row.assignedAt === null) return change.assigneeId === null;
  return !change.resetHops || (row.assignmentHops === 0 && !row.assignmentFlagged);
}

/**
 * The one writer of `cod_order`'s assignee and assignment columns (D4403), used by distribution and order-ops'
 * creator row. Every method runs in the caller's transaction; {@link assign} locks the row and so needs one.
 */
@Injectable()
export class CodOrderAssignmentWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /**
   * Sets the assignee of the business's order `codOrderId` under its row lock and stamps `assignedAt`, the
   * unassign of an assigned order included. `unchanged` when the row already is as asked (or, with `onlyIfNeverAssigned`, was ever
   * assigned); `not-found` for another business's or an unknown order.
   */
  async assign(scope: TenantScope, codOrderId: string, change: CodOrderAssigneeChange): Promise<CodOrderAssignOutcome> {
    if (!isSnowflake(codOrderId)) return 'not-found';
    const row = await tenantQuery(scope, this.orders, 'o')
      .select(['o.id', 'o.assigneeId', 'o.assignedAt', 'o.assignmentHops', 'o.assignmentFlagged'])
      .andWhere('o.id = :codOrderId', { codOrderId })
      .setLock('pessimistic_write')
      .getOne();
    if (row === null) return 'not-found';
    if (change.onlyIfNeverAssigned && row.assignedAt !== null) return 'unchanged';
    if (isUnchanged(row, change)) return 'unchanged';
    const reset = change.resetHops ? { assignmentHops: 0, assignmentFlagged: false } : {};
    await this.orders.update(scope, { id: row.id }, { assigneeId: change.assigneeId, assignedAt: change.at, ...reset });
    return 'assigned';
  }

  /**
   * Writes a reclaim's result on the business's order `codOrderId`, which the caller has locked and re-checked
   * (D4415, M1). `assignedAt` becomes `mark.at` whether the order moved or stayed, so its clock restarts (B3).
   */
  async markReclaim(scope: TenantScope, codOrderId: string, mark: CodOrderReclaimMark): Promise<void> {
    await this.orders.update(
      scope,
      { id: codOrderId },
      {
        assigneeId: mark.assigneeId,
        assignmentHops: mark.hops,
        assignmentFlagged: mark.flagged,
        assignedAt: mark.at,
      },
    );
  }

  /**
   * Records a staff action on the business's order `codOrderId` (D4413): a plain update without a row lock, so a
   * status move or an edit that holds it already never waits. `administratorId` is null for a superadmin.
   */
  async touch(scope: TenantScope, codOrderId: string, administratorId: number | null, at: Date): Promise<void> {
    if (!isSnowflake(codOrderId)) return;
    await this.orders.update(scope, { id: codOrderId }, { lastTouchedAt: at, lastTouchedById: administratorId });
  }
}

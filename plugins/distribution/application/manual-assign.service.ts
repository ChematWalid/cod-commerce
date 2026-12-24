import {
  type AssignOutcome,
  type AssignRequest,
  type AssignResult,
  FINISHED_ORDER_STATES,
  type TenantScope,
} from '@cod/shared';
import { DISTRIBUTION_ERROR_CODES as C } from '../domain/constants';
import { canTakeManually } from '../domain/eligibility';
import { DistributionRefusalError } from '../domain/errors';
import type { AssignableMember, AssignableMembers } from '../domain/ports/assignable-members.port';
import type { AssigneeActivityLog } from '../domain/ports/assignee-activity.port';
import type { AssignmentOrderFacts, AssignmentOrders } from '../domain/ports/assignment-orders.port';
import type { BusinessLock } from '../domain/ports/rule-store.port';
import type { ManualAssignSignals } from '../domain/ports/signals.port';
import type { AssignmentRecorder } from './assignment-recorder';
import type { AssignCaller, OrderReach } from './order-reach';

/**
 * Why `caller` may not move `order` to `target`, or null when they may: out of reach is `not-found`; on an
 * assigned-only store the caller's own order is `refused`, another's `not-found` (R1); a target blind to the order's
 * store is `refused` (R3); a finished order within reach is `refused` too (issue 618).
 */
function blockedOutcomeOf(
  { storeIds, assigned }: AssignCaller,
  order: AssignmentOrderFacts,
  target: AssignableMember | null,
): AssignOutcome | null {
  if (!storeIds.includes(order.storeId)) return 'not-found';
  if (assigned?.storeIds.includes(order.storeId) === true) {
    return order.assigneeId === assigned.administratorId ? 'refused' : 'not-found';
  }
  if (FINISHED_ORDER_STATES.includes(order.status)) return 'refused';
  return target !== null && !canTakeManually(target, order.storeId) ? 'refused' : null;
}

/** What a manual assign reads and writes through; every port but the reach runs on the reach's transaction. */
export interface ManualAssignPorts<C> {
  readonly reach: OrderReach<C>;
  readonly lock: BusinessLock;
  readonly members: AssignableMembers;
  readonly orders: AssignmentOrders;
  readonly recorder: AssignmentRecorder;
  readonly activity: AssigneeActivityLog;
  readonly signals: ManualAssignSignals;
  readonly clock?: () => Date;
}

/**
 * Manual and bulk assign (D4416): a manager hands orders to a member, or takes them back. Limits and "stop receiving"
 * do not apply; the member must still see the order's store (R3). Each order is its own transaction.
 */
export class ManualAssignService<C> {
  private readonly clock: () => Date;

  constructor(private readonly ports: ManualAssignPorts<C>) {
    this.clock = ports.clock ?? (() => new Date());
  }

  /**
   * Assigns each of `request.orderIds` to `request.assigneeId` (null unassigns); one outcome per order, in request
   * order. A fault rolls back its own order alone, which answers `failed`; the others go on.
   *
   * @throws a forbidden error when no store holds `orders.edit` and `orders.view-all` (before any read).
   * @throws {DistributionRefusalError} `assignee-not-eligible` before any write, for a target who is not an active
   * member of the caller's business.
   */
  assign(ctx: C, request: AssignRequest): Promise<AssignResult> {
    return this.ports.signals.assigning(() => this.assignAll(ctx, request));
  }

  private async assignAll(ctx: C, { orderIds, assigneeId }: AssignRequest): Promise<AssignResult> {
    const target = await this.ports.reach.run(ctx, ({ scope }) => this.targetOf(scope, assigneeId));
    const results: { orderId: string; outcome: AssignOutcome }[] = [];
    for (const orderId of orderIds) results.push({ orderId, outcome: await this.outcomeOf(ctx, orderId, target) });
    return { results };
  }

  /** One order in its own transaction; a fault is reported by the error's name (no buyer data) and answers `failed`. */
  private async outcomeOf(ctx: C, orderId: string, target: AssignableMember | null): Promise<AssignOutcome> {
    try {
      const outcome = await this.ports.reach.run(ctx, (caller) => this.assignOne(caller, orderId, target));
      this.ports.signals.itemEnded({ outcome, reason: target === null ? 'unassigned' : 'manual' });
      return outcome;
    } catch (error) {
      this.ports.signals.assignFailed({ orderId, error: error instanceof Error ? error.name : typeof error });
      return 'failed';
    }
  }

  /** The target member, or null to unassign. */
  private async targetOf(scope: TenantScope, assigneeId: string | null): Promise<AssignableMember | null> {
    if (assigneeId === null) return null;
    const member = (await this.ports.members.list(scope)).find((one) => one.administratorId === assigneeId);
    if (member === undefined || !member.active) throw new DistributionRefusalError(C.ASSIGNEE_NOT_ELIGIBLE);
    return member;
  }

  /** One order under the business lock, then its row lock (the pick's order, m9). */
  private async assignOne(
    caller: AssignCaller,
    orderId: string,
    target: AssignableMember | null,
  ): Promise<AssignOutcome> {
    const { scope } = caller;
    await this.ports.lock.lockBusiness(scope);
    const order = await this.ports.orders.factsOf(scope, orderId, { lock: true });
    if (order === undefined) return 'not-found';
    const blocked = blockedOutcomeOf(caller, order, target);
    if (blocked !== null) return blocked;
    const to = target?.administratorId ?? null;
    const change = { assigneeId: to, at: this.clock(), resetHops: true, onlyIfNeverAssigned: false };
    const outcome = await this.ports.orders.assign(scope, order.codOrderId, change);
    if (outcome !== 'assigned') return outcome;
    const { codOrderId, storeId } = order;
    const reason = to === null ? 'unassigned' : 'manual';
    const record = {
      codOrderId,
      storeId,
      from: order.assigneeId,
      to,
      how: 'manual',
      reason,
      ruleId: null,
      hop: null,
    } as const;
    await this.ports.recorder.record(scope, { ...record, actorKind: 'staff', actorId: caller.actorId });
    await this.ports.activity.record(scope, { codOrderId, storeId });
    return 'assigned';
  }
}

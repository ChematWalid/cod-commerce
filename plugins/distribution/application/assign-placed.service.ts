import { type CodOrderState, DISTRIBUTION_DEFAULTS, OPEN_ORDER_STATES, type TenantScope } from '@cod/shared';
import { MS_PER_SECOND } from '../domain/constants';
import { type DecideInput, type Decision, decideAssignee } from '../domain/decide';
import type { AssignableMembers } from '../domain/ports/assignable-members.port';
import type { AssignmentOrderFacts, AssignmentOrders } from '../domain/ports/assignment-orders.port';
import type { AssignmentStore } from '../domain/ports/assignment-store.port';
import type { ProductManagers } from '../domain/ports/product-managers.port';
import type { DistributionSignals } from '../domain/ports/signals.port';
import type { AssignmentRecorder } from './assignment-recorder';
import { pickInputOf } from './pick-input';

/** What an automatic pick reads and writes through; every port runs on the caller's transaction (M10). */
export interface AssignPlacedPorts {
  readonly store: AssignmentStore;
  readonly orders: AssignmentOrders;
  readonly members: AssignableMembers;
  readonly managers: ProductManagers;
  readonly recorder: AssignmentRecorder;
  readonly signals: DistributionSignals;
  readonly clock?: () => Date;
}

const OPEN: readonly CodOrderState[] = OPEN_ORDER_STATES;

/** Only an open, non-spam order never assigned (nor unassigned by hand) is picked automatically (D4402, m10). */
const isAutoAssignable = ({ status, isSpam, assignedAt }: AssignmentOrderFacts): boolean =>
  OPEN.includes(status) && !isSpam && assignedAt === null;

/**
 * Hands a placed order to a member (D4409, D4410), in the caller's transaction: the business lock first, then the
 * order's row lock (never the other way round, m9), then every read on that same transaction. A repeat delivery, or an
 * order its creator or a manager already holds, is skipped.
 */
export class AssignPlacedService {
  private readonly clock: () => Date;

  constructor(private readonly ports: AssignPlacedPorts) {
    this.clock = ports.clock ?? (() => new Date());
  }

  /**
   * Picks and writes the assignee of the business's order `codOrderId`; `skipped` when it is not to be picked.
   *
   * @throws {AssignmentSettingsInvalidError} when the business's stored settings no longer parse.
   */
  assign(scope: TenantScope, codOrderId: string): Promise<Decision | 'skipped'> {
    return this.ports.signals.picking(() => this.pick(scope, codOrderId));
  }

  private async pick(scope: TenantScope, codOrderId: string): Promise<Decision | 'skipped'> {
    await this.ports.store.lockBusiness(scope);
    const order = await this.ports.orders.factsOf(scope, codOrderId, { lock: true });
    if (order === undefined || !isAutoAssignable(order)) return 'skipped';
    const stored = await this.ports.store.settingsOf(scope);
    const { mode } = stored?.settings ?? DISTRIBUTION_DEFAULTS;
    const pointer = stored?.turnPointer ?? null;
    if (mode === 'nobody') return { assigneeId: null, reason: null, ruleId: null, skips: [], pointer };
    const input = await pickInputOf(this.ports, scope, { mode, order, pointer });
    const decision = decideAssignee(input);
    await this.write(scope, order, input, decision);
    return decision;
  }

  /** Writes the decision of `input`'s pick on `order`: the assignee, its timeline row and a moved pointer. */
  private async write(
    scope: TenantScope,
    order: AssignmentOrderFacts,
    { mode, pointer: previousPointer }: DecideInput,
    { assigneeId, reason, ruleId, skips, pointer }: Decision,
  ): Promise<void> {
    if (assigneeId === null || reason === null) {
      this.ports.signals.unassignedLeft({ mode, skips });
      return;
    }
    const at = this.clock();
    const change = { assigneeId, at, resetHops: false, onlyIfNeverAssigned: true };
    // Under both locks the order was never assigned, so this writes; the check keeps a lost write from being recorded.
    if ((await this.ports.orders.assign(scope, order.codOrderId, change)) !== 'assigned') return;
    const { codOrderId, storeId } = order;
    const record = { codOrderId, storeId, from: null, to: assigneeId, how: 'auto', reason, ruleId, hop: null } as const;
    await this.ports.recorder.record(scope, { ...record, actorKind: 'system', actorId: null });
    if (pointer !== previousPointer) await this.ports.store.savePointer(scope, pointer);
    const seconds = (at.getTime() - order.createdAt.getTime()) / MS_PER_SECOND;
    this.ports.signals.assigned({ how: 'auto', reason, mode, skips, seconds });
  }
}

import { type AssignmentSettings, DISTRIBUTION_DEFAULTS, RECLAIMABLE_STATE, type TenantScope } from '@cod/shared';
import { RECLAIM_BATCH_SIZE } from '../domain/constants';
import { decideAssignee } from '../domain/decide';
import { AssignmentSettingsInvalidError } from '../domain/errors';
import type { AssignableMembers } from '../domain/ports/assignable-members.port';
import type { AssignmentOrderFacts } from '../domain/ports/assignment-orders.port';
import type { AssignmentStore } from '../domain/ports/assignment-store.port';
import type { ProductManagers } from '../domain/ports/product-managers.port';
import type {
  AssignmentFlag,
  AssignmentFlags,
  BusinessPages,
  ReclaimCandidate,
  ReclaimOrders,
  ReclaimSignals,
  ScopedTransactions,
} from '../domain/ports/reclaim.port';
import { clockStartOf, reclaimStep } from '../domain/reclaim';
import { cutoffBefore } from '../domain/working-hours';
import type { AssignmentRecorder } from './assignment-recorder';
import { pickInputOf } from './pick-input';

/** What the reclaim reads and writes through; every port but the pages and the scan runs on the order's transaction. */
export interface ReclaimPorts {
  readonly store: AssignmentStore;
  readonly orders: ReclaimOrders;
  readonly members: AssignableMembers;
  readonly managers: ProductManagers;
  readonly recorder: AssignmentRecorder;
  readonly transactions: ScopedTransactions;
  readonly flags: AssignmentFlags;
  readonly businesses: BusinessPages;
  readonly signals: ReclaimSignals;
  /** The wall clock a hop is stamped with; defaults to the system clock. */
  readonly clock?: () => Date;
}

/** What one business's run did; `skipped` orders changed between the scan and their lock (M1). */
export interface ReclaimOutcome {
  moved: number;
  kept: number;
  flagged: number;
  skipped: number;
  failed: number;
}

/** What one whole run did, for the scheduler's log. */
export interface ReclaimTotals {
  businesses: number;
  moved: number;
  kept: number;
  flagged: number;
  failed: number;
}

type OrderResult =
  { readonly outcome: 'skipped' } | { readonly outcome: 'moved' | 'kept'; readonly flag: AssignmentFlag | null };

const SKIPPED: OrderResult = { outcome: 'skipped' };

/** Settings under which reclaim takes nothing (D4415): mode nobody, or reclaim off. */
const isReclaimOff = ({ mode, reclaimMinutes }: AssignmentSettings): boolean =>
  mode === 'nobody' || reclaimMinutes === null;

/** The scanned order is still as the scan saw it and still stale, now that its row is locked (M1). */
function isStillStale(order: AssignmentOrderFacts | undefined, scanned: ReclaimCandidate, cutoff: Date): boolean {
  if (order === undefined || order.status !== RECLAIMABLE_STATE || order.isSpam || order.flagged) return false;
  return order.assigneeId === scanned.assigneeId && clockStartOf(order) < cutoff;
}

/**
 * The reclaim (D4415): an assigned `Pending` order nobody worked on for the business's reclaim minutes, counted in
 * working hours only, goes to another eligible member (or stays when there is none); both restart its clock (B3), and
 * the hop that reaches max hops flags it for a manager. Safe to run late and twice: the clock is recomputed and each
 * order is re-checked under its lock.
 */
export class ReclaimService {
  private readonly clock: () => Date;

  constructor(private readonly ports: ReclaimPorts) {
    this.clock = ports.clock ?? (() => new Date());
  }

  /** Reclaims in every active business, page by page; a business that fails is logged and the run goes on. */
  run(now: Date): Promise<ReclaimTotals> {
    return this.ports.signals.running(() => this.runAll(now));
  }

  private async runAll(now: Date): Promise<ReclaimTotals> {
    const totals: ReclaimTotals = { businesses: 0, moved: 0, kept: 0, flagged: 0, failed: 0 };
    let after: string | undefined;
    do {
      const page = await this.ports.businesses.after(after);
      for (const scope of page.scopes) await this.runCounted(scope, now, totals);
      after = page.nextAfter;
    } while (after !== undefined);
    return totals;
  }

  /**
   * Reclaims the business's stale orders at `now`, each in its own transaction (M2); the working-hours clock is read
   * once for the business. A failing order is logged and the others go on.
   */
  async runBusiness(scope: TenantScope, now: Date): Promise<ReclaimOutcome> {
    const outcome: ReclaimOutcome = { moved: 0, kept: 0, flagged: 0, skipped: 0, failed: 0 };
    const settings = (await this.ports.store.settingsOf(scope))?.settings ?? DISTRIBUTION_DEFAULTS;
    if (isReclaimOff(settings) || settings.reclaimMinutes === null) return outcome;
    const cutoff = cutoffBefore(now, settings.reclaimMinutes, settings.workingHours);
    if (cutoff === null) return outcome;
    const candidates = await this.ports.orders.reclaimCandidates(scope, cutoff, RECLAIM_BATCH_SIZE);
    for (const candidate of candidates) {
      try {
        const result = await this.ports.transactions.run(scope, (tx) => this.reclaimOne(tx, candidate, cutoff, now));
        this.count(outcome, result);
      } catch (error: unknown) {
        outcome.failed += 1;
        this.ports.signals.reclaimFailed({ businessId: scope.businessId, codOrderId: candidate.codOrderId, error });
      }
    }
    return outcome;
  }

  private async runCounted(scope: TenantScope, now: Date, totals: ReclaimTotals): Promise<void> {
    try {
      const { moved, kept, flagged, failed } = await this.runBusiness(scope, now);
      totals.businesses += 1;
      totals.moved += moved;
      totals.kept += kept;
      totals.flagged += flagged;
      totals.failed += failed;
    } catch (error: unknown) {
      // The merchant's data, not a fault of the run: skipped like the order.placed consumer, so no failure alert fires.
      if (error instanceof AssignmentSettingsInvalidError) {
        this.ports.signals.settingsInvalid();
        return;
      }
      totals.failed += 1;
      this.ports.signals.reclaimFailed({ businessId: scope.businessId, codOrderId: null, error });
    }
  }

  /** One order in `tx`: the business lock, then the row lock (m9), the re-check (M1), and the settings as they are now. */
  private async reclaimOne(
    tx: TenantScope,
    candidate: ReclaimCandidate,
    cutoff: Date,
    now: Date,
  ): Promise<OrderResult> {
    await this.ports.store.lockBusiness(tx);
    const order = await this.ports.orders.factsOf(tx, candidate.codOrderId, { lock: true });
    if (order === undefined || !isStillStale(order, candidate, cutoff)) return SKIPPED;
    const stored = await this.ports.store.settingsOf(tx);
    const settings = stored?.settings ?? DISTRIBUTION_DEFAULTS;
    if (isReclaimOff(settings)) return SKIPPED;
    return this.handOn(tx, order, candidate.assigneeId, settings, stored?.turnPointer ?? null, now);
  }

  /** Picks another member for `order` (or keeps `current`), writes the hop, its timeline row and a flag. */
  // eslint-disable-next-line max-params -- one reclaim's locked facts, passed on from reclaimOne
  private async handOn(
    tx: TenantScope,
    order: AssignmentOrderFacts,
    current: string,
    settings: AssignmentSettings,
    pointer: string | null,
    now: Date,
  ): Promise<OrderResult> {
    const input = await pickInputOf(this.ports, tx, { mode: settings.mode, order, pointer });
    const decision = decideAssignee({ ...input, exclude: current });
    const moved = decision.assigneeId !== null;
    // Stamped when written, not at the run's start: a slow run would hand the next member a shortened clock, and an
    // overlapping later run would pass the re-check and hop the order again.
    const at = new Date(Math.max(now.getTime(), this.clock().getTime()));
    const step = reclaimStep(order, settings.maxHops, moved, at);
    const to = decision.assigneeId ?? current;
    const { codOrderId, storeId } = order;
    const { hops, flagged } = step;
    await this.ports.orders.markReclaim(tx, codOrderId, { assigneeId: to, hops, flagged, at: step.assignedAt });
    const ruleId = moved ? decision.ruleId : null;
    const record = {
      codOrderId,
      storeId,
      from: current,
      to,
      how: 'auto',
      reason: step.reason,
      ruleId,
      hop: hops,
    } as const;
    await this.ports.recorder.record(tx, { ...record, actorKind: 'system', actorId: null });
    if (moved && decision.pointer !== pointer) await this.ports.store.savePointer(tx, decision.pointer);
    const flag = flagged ? { codOrderId, storeId, hops } : null;
    if (flag !== null) await this.ports.flags.flagged(tx, flag);
    return { outcome: moved ? 'moved' : 'kept', flag };
  }

  /** Counts a committed result and reports it (after the commit, so a rolled-back order is never reported). */
  private count(outcome: ReclaimOutcome, result: OrderResult): void {
    outcome[result.outcome] += 1;
    if (result.outcome === 'skipped' || result.flag === null) {
      this.ports.signals.reclaimed({ outcome: result.outcome });
      return;
    }
    outcome.flagged += 1;
    this.ports.signals.flagged(result.flag);
  }
}

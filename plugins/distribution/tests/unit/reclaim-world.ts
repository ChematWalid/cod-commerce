import { type AssignmentRuleView, type TenantScope, toBusinessId } from '@cod/shared';
import { AssignmentRecorder } from '../../application/assignment-recorder';
import { ReclaimService } from '../../application/reclaim.service';
import type { AssignableMember } from '../../domain/ports/assignable-members.port';
import type { AssignmentOrderFacts } from '../../domain/ports/assignment-orders.port';
import type { StoredAssignmentSettings } from '../../domain/ports/assignment-store.port';
import type { AssignmentTimelineEntry } from '../../domain/ports/assignment-timeline.port';
import type { AssignmentFlag, ReclaimCandidate, ReclaimMark } from '../../domain/ports/reclaim.port';
import { clockStartOf } from '../../domain/reclaim';
import { member } from './member-fixture';
import { NOW, RECLAIM_ON } from './reclaim-fixture';

export const A: TenantScope = { businessId: toBusinessId('1') };
export const B: TenantScope = { businessId: toBusinessId('2') };

/** One business's orders, settings and members in memory, with every write recorded. */
export class World {
  readonly orders = new Map<string, AssignmentOrderFacts>();
  stored: StoredAssignmentSettings | null = { settings: RECLAIM_ON, turnPointer: null };
  /** What reading the settings throws instead of answering, when set. */
  settingsError: Error | null = null;
  members: AssignableMember[] = [member('1'), member('2')];
  readonly marks: { codOrderId: string; mark: ReclaimMark }[] = [];
  readonly rows: AssignmentTimelineEntry[] = [];
  readonly flags: AssignmentFlag[] = [];
  readonly pointers: (string | null)[] = [];
  readonly calls: string[] = [];
  /** The failure signals the run sent, by kind. */
  readonly signalled: string[] = [];
  /** Runs inside a transaction before its work: a concurrent change landing between the scan and the lock. */
  beforeWork: (codOrderId: string) => void = () => undefined;
  failOn: string | null = null;
  /** The wall clock while the run works; a slow run reads it later than the run's `now`. */
  clockAt = NOW;
  private current = '';

  add(order: AssignmentOrderFacts): void {
    this.orders.set(order.codOrderId, order);
  }

  readonly orderPorts = {
    factsOf: (_s: TenantScope, id: string, { lock }: { readonly lock: boolean }) => {
      this.calls.push(lock ? 'facts-locked' : 'facts');
      if (id === this.failOn) return Promise.reject(new Error('boom'));
      return Promise.resolve(this.orders.get(id));
    },
    openCountsByAssignee: () => Promise.resolve(new Map<string, number>()),
    assign: () => Promise.reject(new Error('reclaim never assigns through assign')),
    reclaimCandidates: (_s: TenantScope, cutoff: Date, limit: number): Promise<readonly ReclaimCandidate[]> =>
      Promise.resolve(
        [...this.orders.values()]
          .filter((o) => o.status === 'Pending' && !o.flagged && o.assigneeId !== null && clockStartOf(o) < cutoff)
          .slice(0, limit)
          .map((o) => ({ codOrderId: o.codOrderId, assigneeId: String(o.assigneeId) })),
      ),
    markReclaim: (_s: TenantScope, codOrderId: string, mark: ReclaimMark) => {
      this.marks.push({ codOrderId, mark });
      const order = this.orders.get(codOrderId);
      if (order !== undefined) {
        const { assigneeId, hops, flagged, at } = mark;
        this.orders.set(codOrderId, { ...order, assigneeId, hops, flagged, assignedAt: at });
      }
      return Promise.resolve();
    },
  };

  service(pages: TenantScope[][] = [[A]]): ReclaimService {
    let page = 0;
    return new ReclaimService({
      store: {
        lockBusiness: () => Promise.resolve(void this.calls.push('lock')),
        settingsOf: () =>
          this.settingsError === null ? Promise.resolve(this.stored) : Promise.reject(this.settingsError),
        savePointer: (_s, id) => Promise.resolve(void this.pointers.push(id)),
        rulesOf: (): Promise<readonly AssignmentRuleView[]> => Promise.resolve([]),
      },
      orders: this.orderPorts,
      members: { list: () => Promise.resolve(this.members) },
      managers: { of: () => Promise.resolve([]) },
      recorder: new AssignmentRecorder({ append: (_s, entry) => Promise.resolve(void this.rows.push(entry)) }),
      transactions: {
        run: (scope, work) => {
          this.calls.push('tx');
          return work(scope);
        },
      },
      flags: { flagged: (_s, flag) => Promise.resolve(void this.flags.push(flag)) },
      businesses: {
        after: () => {
          const scopes = pages[page] ?? [];
          page += 1;
          return Promise.resolve({ scopes, nextAfter: page < pages.length ? String(page) : undefined });
        },
      },
      signals: {
        reclaimed: () => undefined,
        flagged: () => undefined,
        reclaimFailed: () => void this.signalled.push('failed'),
        settingsInvalid: () => void this.signalled.push('settings-invalid'),
        running: (work) => work(),
      },
      clock: () => this.clockAt,
    });
  }

  /** The service with `beforeWork` run at the start of each order's transaction. */
  racing(): ReclaimService {
    const service = this.service();
    const factsOf = this.orderPorts.factsOf;
    this.orderPorts.factsOf = (scope, id, options) => {
      if (options.lock && this.current !== id) {
        this.current = id;
        this.beforeWork(id);
      }
      return factsOf(scope, id, options);
    };
    return service;
  }
}

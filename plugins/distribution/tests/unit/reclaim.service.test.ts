import { type AssignmentRuleView, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { AssignmentRecorder } from '../../application/assignment-recorder';
import { ReclaimService } from '../../application/reclaim.service';
import type { AssignableMember } from '../../domain/ports/assignable-members.port';
import type { AssignmentOrderFacts } from '../../domain/ports/assignment-orders.port';
import type { StoredAssignmentSettings } from '../../domain/ports/assignment-store.port';
import type { AssignmentTimelineEntry } from '../../domain/ports/assignment-timeline.port';
import type { AssignmentFlag, ReclaimCandidate, ReclaimMark } from '../../domain/ports/reclaim.port';
import { clockStartOf } from '../../domain/reclaim';
import { member } from './member-fixture';
import { ago, MINUTE, NOW, RECLAIM_ON, stale } from './reclaim-fixture';

const A: TenantScope = { businessId: toBusinessId('1') };
const B: TenantScope = { businessId: toBusinessId('2') };

/** One business's orders, settings and members in memory, with every write recorded. */
class World {
  readonly orders = new Map<string, AssignmentOrderFacts>();
  stored: StoredAssignmentSettings | null = { settings: RECLAIM_ON, turnPointer: null };
  members: AssignableMember[] = [member('1'), member('2')];
  readonly marks: { codOrderId: string; mark: ReclaimMark }[] = [];
  readonly rows: AssignmentTimelineEntry[] = [];
  readonly flags: AssignmentFlag[] = [];
  readonly pointers: (string | null)[] = [];
  readonly calls: string[] = [];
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
        settingsOf: () => Promise.resolve(this.stored),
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
        reclaimFailed: () => undefined,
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

describe('ReclaimService (D4415)', () => {
  let world: World;

  beforeEach(() => {
    world = new World();
  });

  it('moves an order untouched for 60 working minutes to another member: hop 1, reason reclaim, system row', async () => {
    // Arrange
    world.add(stale('500'));

    // Act
    const outcome = await world.service().runBusiness(A, NOW);

    // Assert
    expect(outcome).toEqual({ moved: 1, kept: 0, flagged: 0, skipped: 0, failed: 0 });
    expect(world.marks).toEqual([{ codOrderId: '500', mark: { assigneeId: '2', hops: 1, flagged: false, at: NOW } }]);
    expect(world.rows).toEqual([
      {
        codOrderId: '500',
        storeId: '10',
        actorKind: 'system',
        actorId: null,
        payload: { fromAssigneeId: '1', toAssigneeId: '2', how: 'auto', reason: 'reclaim', ruleId: null, hop: 1 },
      },
    ]);
  });

  it('takes the business lock before the order row lock, one transaction per order (M2)', async () => {
    // Arrange
    world.add(stale('500'));
    world.add(stale('501'));

    // Act
    await world.service().runBusiness(A, NOW);

    // Assert
    expect(world.calls).toEqual(['tx', 'lock', 'facts-locked', 'tx', 'lock', 'facts-locked']);
  });

  it('leaves an order touched 10 minutes ago alone', async () => {
    // Arrange
    world.add(stale('500', { lastTouchedAt: ago(10) }));

    // Act
    const outcome = await world.service().runBusiness(A, NOW);

    // Assert
    expect(outcome.moved).toBe(0);
    expect(world.marks).toEqual([]);
  });

  it('keeps the assignee when nobody else is eligible, counts the hop and does not hop it again on the next run (B3)', async () => {
    // Arrange
    world.members = [member('1'), member('2', { receivingOrders: false })];
    world.add(stale('500'));
    await world.service().runBusiness(A, NOW);

    // Act
    const next = await world.service().runBusiness(A, new Date(NOW.getTime() + 5 * MINUTE));

    // Assert
    expect(world.marks).toEqual([{ codOrderId: '500', mark: { assigneeId: '1', hops: 1, flagged: false, at: NOW } }]);
    expect(world.rows[0]?.payload).toMatchObject({ fromAssigneeId: '1', toAssigneeId: '1', reason: 'reclaim-kept' });
    expect(next).toEqual({ moved: 0, kept: 0, flagged: 0, skipped: 0, failed: 0 });
  });

  it('restarts the clock when the hop is written, not when a slow run began, so an overlapping run cannot hop it again', async () => {
    // Arrange: the run began at NOW but reaches the order 6 minutes later
    world.add(stale('500'));
    world.clockAt = new Date(NOW.getTime() + 6 * MINUTE);
    await world.service().runBusiness(A, NOW);

    // Act: the next run, 31 minutes after NOW, has a cutoff past NOW but before the hop
    const next = await world.service().runBusiness(A, new Date(NOW.getTime() + 31 * MINUTE));

    // Assert
    expect(world.marks.map(({ mark }) => mark.at)).toEqual([world.clockAt]);
    expect(next).toEqual({ moved: 0, kept: 0, flagged: 0, skipped: 0, failed: 0 });
  });

  it('flags the order at max hops, writes the flagged event, and the next run skips it', async () => {
    // Arrange
    world.add(stale('500', { hops: 2 }));
    const service = world.service();
    await service.runBusiness(A, NOW);

    // Act
    const next = await service.runBusiness(A, new Date(NOW.getTime() + 120 * MINUTE));

    // Assert
    expect(world.marks).toEqual([{ codOrderId: '500', mark: { assigneeId: '2', hops: 3, flagged: true, at: NOW } }]);
    expect(world.flags).toEqual([{ codOrderId: '500', storeId: '10', hops: 3 }]);
    expect(next.moved + next.kept).toBe(0);
  });

  it.each([
    ['mode nobody', { settings: { ...RECLAIM_ON, mode: 'nobody' }, turnPointer: null }],
    ['reclaim off', { settings: { ...RECLAIM_ON, reclaimMinutes: null }, turnPointer: null }],
    ['no saved settings (default nobody)', null],
  ] as const)('skips the business in %s without scanning it', async (_name, stored) => {
    // Arrange
    world.stored = stored;
    world.add(stale('500'));

    // Act
    const outcome = await world.service().runBusiness(A, NOW);

    // Assert
    expect(outcome.moved).toBe(0);
    expect(world.calls).toEqual([]);
  });

  it.each([
    ['touched', (o: AssignmentOrderFacts) => ({ ...o, lastTouchedAt: ago(1) })],
    ['reassigned by hand', (o: AssignmentOrderFacts) => ({ ...o, assigneeId: '2', assignedAt: ago(1), hops: 0 })],
    ['confirmed', (o: AssignmentOrderFacts) => ({ ...o, status: 'Confirmed' as const })],
    ['scheduled', (o: AssignmentOrderFacts) => ({ ...o, status: 'Scheduled' as const })],
    ['marked spam', (o: AssignmentOrderFacts) => ({ ...o, isSpam: true })],
  ])('leaves an order %s after the scan and before its lock alone (M1)', async (_name, change) => {
    // Arrange
    world.add(stale('500'));
    world.beforeWork = (id) => {
      const order = world.orders.get(id);
      if (order !== undefined) world.orders.set(id, change(order));
    };

    // Act
    const outcome = await world.racing().runBusiness(A, NOW);

    // Assert
    expect(outcome).toEqual({ moved: 0, kept: 0, flagged: 0, skipped: 1, failed: 0 });
    expect(world.marks).toEqual([]);
    expect(world.rows).toEqual([]);
  });

  it('logs a failing order and still moves the others (M2)', async () => {
    // Arrange
    world.add(stale('500'));
    world.add(stale('501'));
    world.failOn = '500';

    // Act
    const outcome = await world.service().runBusiness(A, NOW);

    // Assert
    expect(outcome).toMatchObject({ moved: 1, failed: 1 });
    expect(world.marks.map(({ codOrderId }) => codOrderId)).toEqual(['501']);
  });

  it('saves the in-turn pointer when a reclaim moves the order', async () => {
    // Arrange
    world.stored = { settings: { ...RECLAIM_ON, mode: 'in-turn' }, turnPointer: '1' };
    world.add(stale('500'));

    // Act
    await world.service().runBusiness(A, NOW);

    // Assert
    expect(world.pointers).toEqual(['2']);
  });

  it('runs every business of every page and goes on after a business that fails', async () => {
    // Arrange
    world.add(stale('500'));
    const service = world.service([[B], [A]]);
    const runBusiness = service.runBusiness.bind(service);
    service.runBusiness = (scope, now) =>
      scope === B ? Promise.reject(new Error('settings')) : runBusiness(scope, now);

    // Act
    const totals = await service.run(NOW);

    // Assert
    expect(totals).toEqual({ businesses: 1, moved: 1, kept: 0, flagged: 0, failed: 1 });
  });
});

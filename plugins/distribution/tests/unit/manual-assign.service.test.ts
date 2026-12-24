import { type TenantScope, toBusinessId, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { AssignmentRecorder } from '../../application/assignment-recorder';
import { ManualAssignService } from '../../application/manual-assign.service';
import type { AssignCaller, OrderReach } from '../../application/order-reach';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import type { AssignableMember } from '../../domain/ports/assignable-members.port';
import type {
  AssigneeChange,
  AssignmentOrderFacts,
  AssignmentOrders,
  AssignOutcome,
} from '../../domain/ports/assignment-orders.port';
import type { AssignmentTimelineEntry } from '../../domain/ports/assignment-timeline.port';
import { member } from './member-fixture';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };
const NOW = new Date('2026-03-01T10:00:00.000Z');
const FORBIDDEN = 'forbidden';

const order = (codOrderId: string, storeId: string, assigneeId: string | null): AssignmentOrderFacts => ({
  codOrderId,
  storeId,
  status: 'Pending',
  isSpam: false,
  assigneeId,
  assignedAt: NOW,
  hops: 2,
  flagged: true,
  lastTouchedAt: null,
  createdAt: NOW,
  wilayaCode: '16',
  source: 'storefront',
  total: 5000,
  productIds: [],
});

/** The ports of a manual assign in memory, recording the calls in order. */
class World implements AssignmentOrders, OrderReach<string> {
  caller: Omit<AssignCaller, 'scope'> | undefined = { storeIds: ['10', '20'], actorId: 9 };
  members: AssignableMember[] = [member('1'), member('2', { receivingOrders: false, maxOpenOrders: 0 })];
  orders = new Map<string, AssignmentOrderFacts>([
    ['500', order('500', '10', null)],
    ['501', order('501', '20', '1')],
    ['502', order('502', '30', null)],
  ]);
  readonly calls: string[] = [];
  readonly changes: AssigneeChange[] = [];
  readonly rows: AssignmentTimelineEntry[] = [];
  readonly activity: string[] = [];
  readonly failures: { orderId: string; error: string }[] = [];
  /** The order whose write throws, as a database fault would. */
  failing: string | undefined;

  run<T>(_ctx: string, work: (caller: AssignCaller) => Promise<T>): Promise<T> {
    this.calls.push('transaction');
    if (this.caller === undefined) return Promise.reject(new Error(FORBIDDEN));
    return work({ ...this.caller, scope: SCOPE });
  }
  lockBusiness(): Promise<void> {
    this.calls.push('lock');
    return Promise.resolve();
  }
  list(): Promise<readonly AssignableMember[]> {
    this.calls.push('members');
    return Promise.resolve(this.members);
  }
  factsOf(_scope: TenantScope, id: string, { lock }: { readonly lock: boolean }) {
    this.calls.push(lock ? 'facts-locked' : 'facts');
    return Promise.resolve(this.orders.get(id));
  }
  openCountsByAssignee(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(new Map());
  }
  assign(_scope: TenantScope, id: string, change: AssigneeChange): Promise<AssignOutcome> {
    const current = this.orders.get(id);
    if (current === undefined) return Promise.resolve('not-found');
    if (id === this.failing) return Promise.reject(new TypeError('connection reset by +213555000111'));
    if (current.assigneeId === change.assigneeId) return Promise.resolve('unchanged');
    this.changes.push(change);
    this.orders.set(id, { ...current, assigneeId: change.assigneeId });
    return Promise.resolve('assigned');
  }
}

describe('ManualAssignService (D4416, R1, R3)', () => {
  let world: World;
  let service: ManualAssignService<string>;

  beforeEach(() => {
    world = new World();
    const recorder = new AssignmentRecorder({
      append: (_scope, entry) => {
        world.rows.push(entry);
        return Promise.resolve();
      },
    });
    const activity = {
      record: (_scope: TenantScope, { codOrderId }: { codOrderId: string }) => {
        world.activity.push(codOrderId);
        return Promise.resolve();
      },
    };
    const signals = {
      assignFailed: (event: { orderId: string; error: string }) => void world.failures.push(event),
      itemEnded: () => undefined,
      assigning: <T>(work: () => Promise<T>) => work(),
    };
    const ports = { reach: world, lock: world, members: world, orders: world, recorder, activity, signals };
    service = new ManualAssignService({ ...ports, clock: () => NOW });
  });

  const assign = (orderIds: readonly string[], assigneeId: string | null) =>
    service.assign('ctx', {
      orderIds: orderIds.map(toSnowflake),
      assigneeId: assigneeId === null ? null : toSnowflake(assigneeId),
    });

  it('assigns with reason manual, a staff row and hops reset, taking the business lock before the row lock', async () => {
    // Act
    const answer = await assign(['500'], '1');

    // Assert
    expect(answer).toEqual({ results: [{ orderId: '500', outcome: 'assigned' }] });
    expect(world.changes).toEqual([{ assigneeId: '1', at: NOW, resetHops: true, onlyIfNeverAssigned: false }]);
    expect(world.rows).toEqual([
      {
        codOrderId: '500',
        storeId: '10',
        actorKind: 'staff',
        actorId: 9,
        payload: { fromAssigneeId: null, toAssigneeId: '1', how: 'manual', reason: 'manual', ruleId: null, hop: null },
      },
    ]);
    expect(world.activity).toEqual(['500']);
    expect(world.calls).toEqual(['transaction', 'members', 'transaction', 'lock', 'facts-locked']);
  });

  it('answers each order of a bulk on its own: assigned, unchanged and not-found out of reach', async () => {
    // Act
    const answer = await assign(['500', '501', '502', '999'], '1');

    // Assert
    expect(answer.results.map((result) => result.outcome)).toEqual(['assigned', 'unchanged', 'not-found', 'not-found']);
    expect(world.rows).toHaveLength(1);
  });

  it('answers failed for an order whose write throws, reports it without the message and goes on', async () => {
    // Arrange
    world.orders.set('503', order('503', '10', null));
    world.failing = '501';

    // Act
    const answer = await assign(['500', '501', '503'], '2');

    // Assert
    expect(answer.results.map((result) => result.outcome)).toEqual(['assigned', 'failed', 'assigned']);
    expect(world.failures).toEqual([{ orderId: '501', error: 'TypeError' }]);
    expect(world.rows.map((row) => row.codOrderId)).toEqual(['500', '503']);
    expect(world.activity).toEqual(['500', '503']);
  });

  it('accepts a paused member at their limit and unassigns with reason unassigned', async () => {
    // Act
    const paused = await assign(['500'], '2');
    const unassigned = await assign(['501'], null);

    // Assert
    expect([paused.results[0]?.outcome, unassigned.results[0]?.outcome]).toEqual(['assigned', 'assigned']);
    expect(world.rows.map((row) => row.payload.reason)).toEqual(['manual', 'unassigned']);
    expect(world.rows[1]?.payload).toMatchObject({ fromAssigneeId: '1', toAssigneeId: null });
  });

  it('refuses an unknown or inactive target with 422 before any order is read', async () => {
    // Arrange
    world.members = [member('1', { active: false })];

    // Act
    const inactive = assign(['500'], '1');
    const unknown = assign(['500'], '77');

    // Assert
    await expect(inactive).rejects.toMatchObject({ code: C.ASSIGNEE_NOT_ELIGIBLE });
    await expect(unknown).rejects.toMatchObject({ code: C.ASSIGNEE_NOT_ELIGIBLE });
    expect(world.calls).not.toContain('facts-locked');
  });

  it('refuses an order whose store the target cannot see, and only that order (R3)', async () => {
    // Arrange
    world.members = [member('1', { ordersView: { storeAccess: 'some', storeIds: ['10'] } })];

    // Act
    const answer = await assign(['500', '501'], '1');

    // Assert
    expect(answer.results.map((result) => result.outcome)).toEqual(['assigned', 'refused']);
    expect(world.orders.get('501')?.assigneeId).toBe('1');
    expect(world.rows).toHaveLength(1);
  });

  it('refuses an assigned-only caller their own order and answers not-found for one not theirs (R1)', async () => {
    // Arrange
    world.caller = { storeIds: ['10', '20'], assigned: { storeIds: ['20'], administratorId: '1' }, actorId: 1 };
    world.orders.set('503', order('503', '20', '2'));

    // Act
    const answer = await assign(['501', '503', '500'], '2');

    // Assert
    expect(answer.results.map((result) => result.outcome)).toEqual(['refused', 'not-found', 'assigned']);
    expect(world.orders.get('501')?.assigneeId).toBe('1');
  });

  it.each(['Delivered', 'Cancelled', 'Returned'] as const)(
    'refuses to assign or unassign a %s order and writes nothing',
    async (status) => {
      // Arrange
      world.orders.set('501', { ...order('501', '20', '1'), status });

      // Act
      const moved = await assign(['501', '500'], '2');
      const unassigned = await assign(['501'], null);

      // Assert
      expect(moved.results.map((result) => result.outcome)).toEqual(['refused', 'assigned']);
      expect(unassigned.results.map((result) => result.outcome)).toEqual(['refused']);
      expect(world.orders.get('501')?.assigneeId).toBe('1');
      expect(world.rows.map((row) => row.codOrderId)).toEqual(['500']);
      expect(world.activity).toEqual(['500']);
    },
  );

  it('answers not-found, not refused, for a finished order out of reach', async () => {
    // Arrange
    world.orders.set('502', { ...order('502', '30', null), status: 'Delivered' });

    // Act
    const answer = await assign(['502'], '1');

    // Assert
    expect(answer.results.map((result) => result.outcome)).toEqual(['not-found']);
  });

  it('passes the reach refusal through before anything is read', async () => {
    // Arrange
    world.caller = undefined;

    // Act
    const refused = assign(['500'], '1');

    // Assert
    await expect(refused).rejects.toThrow(FORBIDDEN);
    expect(world.calls).toEqual(['transaction']);
  });
});

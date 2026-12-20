import { beforeEach, describe, expect, it } from 'vitest';
import type { AssignmentOrderFacts } from '../../domain/ports/assignment-orders.port';
import { AssignmentSettingsInvalidError } from '../../domain/errors';
import { member } from './member-fixture';
import { ago, MINUTE, NOW, RECLAIM_ON, stale } from './reclaim-fixture';
import { A, B, World } from './reclaim-world';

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

  it('skips a business whose stored settings no longer parse as settings-invalid, not as a failure', async () => {
    // Arrange: the merchant's data, not a fault of the run (the order.placed consumer skips it the same way).
    world.add(stale('500'));
    world.settingsError = new AssignmentSettingsInvalidError();

    // Act
    const totals = await world.service().run(NOW);

    // Assert
    expect(totals).toEqual({ businesses: 0, moved: 0, kept: 0, flagged: 0, failed: 0 });
    expect(world.signalled).toEqual(['settings-invalid']);
    expect(world.marks).toEqual([]);
  });
});

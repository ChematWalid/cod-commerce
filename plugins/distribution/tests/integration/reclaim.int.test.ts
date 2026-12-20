import { type AssignmentSettings, DISTRIBUTION_DEFAULTS } from '@cod/shared';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ReclaimService } from '../../application/reclaim.service';
import { AssignmentSettingsRepository } from '../../infrastructure/assignment-settings.repository';
import { distributionKit, distributionTestEnvironment, type TestMember } from './distribution-kit';

const BOOT_TIMEOUT_MS = 240_000;
const SETUP_TIMEOUT_MS = 180_000;
const MINUTE = 60_000;
/** Sunday 2026-06-07 11:00 in Algiers (UTC+1), inside the default Saturday–Thursday 09:00–18:00. */
const NOW = new Date('2026-06-07T10:00:00.000Z');
const ago = (minutes: number, from = NOW): Date => new Date(from.getTime() - minutes * MINUTE);
const later = (minutes: number): Date => new Date(NOW.getTime() + minutes * MINUTE);
const RECLAIM_ON: AssignmentSettings = { ...DISTRIBUTION_DEFAULTS, mode: 'evenly', reclaimMinutes: 30, maxHops: 3 };
const { server, adminClient } = distributionTestEnvironment(957);

let fixtures: TwoBusinesses;
let kit: ReturnType<typeof distributionKit>;
let first: TestMember;
let second: TestMember;
let foreign: TestMember;
let foreignSecond: TestMember;

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  fixtures = await createTwoBusinesses(adminClient);
  kit = distributionKit(server.app, adminClient, 957_000);
}, BOOT_TIMEOUT_MS);

beforeAll(async () => {
  const { a, b } = fixtures;
  first = await kit.member(a, ['orders.view']);
  second = await kit.member(a, ['orders.view']);
  foreign = await kit.member(b, ['orders.view']);
  foreignSecond = await kit.member(b, ['orders.view']);
}, SETUP_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

/** Saves `settings` for `business`. */
const settle = async (business: BusinessFixture, settings: AssignmentSettings): Promise<void> => {
  await server.app.get(AssignmentSettingsRepository).save(await kit.scopeOf(business), settings);
};

/** A new order of `business` held by `holder` since `at`, with `hops` reclaims behind it. */
const heldOrder = async (
  business: BusinessFixture,
  holder: TestMember,
  at: Date,
  { status = 'Pending', hops = 0, touchedAt = null }: { status?: string; hops?: number; touchedAt?: Date | null } = {},
): Promise<string> => {
  const { id } = await kit.seedOrder(business, business.stores[0], { status });
  await kit.sql(
    `UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = $3, "assignmentHops" = $4, "lastTouchedAt" = $5
     WHERE "id" = $1`,
    [id, holder.administratorId, at, hops, touchedAt],
  );
  return id;
};

const reclaim = async (business: BusinessFixture, now: Date) =>
  server.app.get(ReclaimService).runBusiness(await kit.scopeOf(business), now);

const columnsOf = async (codOrderId: string) => {
  const row = await kit.rowOf(codOrderId);
  return {
    assigneeId: row['assigneeId'],
    hops: row['assignmentHops'],
    flagged: row['assignmentFlagged'],
    assignedAt: (row['assignedAt'] as Date | null)?.toISOString() ?? null,
    lastTouchedAt: row['lastTouchedAt'],
  };
};

beforeEach(async () => {
  // Earlier tests' orders leave the reclaimable set, so each test sees only its own.
  const { a, b } = fixtures;
  await kit.sql(`UPDATE cod_order SET "status" = 'Confirmed' WHERE "businessId" IN ($1, $2)`, [
    a.businessId,
    b.businessId,
  ]);
  await kit.onlyReceiving(a, [first, second]);
  await kit.onlyReceiving(b, [foreign, foreignSecond]);
  await settle(a, RECLAIM_ON);
  await settle(b, { ...RECLAIM_ON, reclaimMinutes: null });
}, SETUP_TIMEOUT_MS);

/** P4.S4 Task 7 (D4415): stale orders go to another member by working-hour minutes, then get flagged. */
describe('reclaim of stale orders', () => {
  it('moves an order untouched for 60 working minutes to another member: hop 1, one system row, not a touch', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await heldOrder(a, first, ago(60));

    // Act
    const outcome = await reclaim(a, NOW);

    // Assert
    expect(outcome).toEqual({ moved: 1, kept: 0, flagged: 0, skipped: 0, failed: 0 });
    const { assignedAt, ...columns } = await columnsOf(order);
    expect(columns).toEqual({ assigneeId: second.administratorId, hops: 1, flagged: false, lastTouchedAt: null });
    // The clock restarts when the hop is written (the wall clock, never before the run's `now`).
    expect(new Date(assignedAt ?? 0).getTime()).toBeGreaterThanOrEqual(NOW.getTime());
    expect((await kit.assignmentOf(order)).events).toEqual([
      {
        actorKind: 'system',
        payload: {
          fromAssigneeId: first.administratorId,
          toAssigneeId: second.administratorId,
          how: 'auto',
          reason: 'reclaim',
          ruleId: null,
          hop: 1,
        },
      },
    ]);
  });

  it('does not count closed Friday time: 10 working minutes since Thursday 17:50 stay, 60 since 17:00 move', async () => {
    // Arrange: Friday 2026-06-05 12:00 in Algiers
    const { a } = fixtures;
    const friday = new Date('2026-06-05T11:00:00.000Z');
    const recent = await heldOrder(a, first, new Date('2026-06-04T16:50:00.000Z'));
    const old = await heldOrder(a, first, new Date('2026-06-04T16:00:00.000Z'));

    // Act
    await reclaim(a, friday);

    // Assert
    expect((await columnsOf(recent)).assigneeId).toBe(first.administratorId);
    expect((await columnsOf(old)).assigneeId).toBe(second.administratorId);
  });

  it('leaves an order touched 10 minutes ago alone', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await heldOrder(a, first, ago(60), { touchedAt: ago(10) });

    // Act
    await reclaim(a, NOW);

    // Assert
    expect((await columnsOf(order)).assigneeId).toBe(first.administratorId);
    expect((await kit.assignmentOf(order)).events).toEqual([]);
  });

  it('never reclaims a Scheduled order (M3)', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await heldOrder(a, first, ago(600), { status: 'Scheduled' });

    // Act
    await reclaim(a, NOW);

    // Assert
    expect(await columnsOf(order)).toMatchObject({ assigneeId: first.administratorId, hops: 0 });
  });

  it('keeps the assignee when nobody else can take it, counts the hop and does not hop it on the next run (B3)', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.onlyReceiving(a, [first]);
    const order = await heldOrder(a, first, ago(60));
    await reclaim(a, NOW);

    // Act
    const next = await reclaim(a, later(10));

    // Assert
    expect(next.kept + next.moved).toBe(0);
    expect(await columnsOf(order)).toMatchObject({ assigneeId: first.administratorId, hops: 1 });
    const { events } = await kit.assignmentOf(order);
    expect(events.map(({ payload }) => payload)).toEqual([
      {
        fromAssigneeId: first.administratorId,
        toAssigneeId: first.administratorId,
        how: 'auto',
        reason: 'reclaim-kept',
        ruleId: null,
        hop: 1,
      },
    ]);
  });

  it('flags the order at max hops, writes an order.assignment_flagged outbox row, and the next run skips it', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await heldOrder(a, first, ago(60), { hops: 2 });
    await reclaim(a, NOW);

    // Act
    const next = await reclaim(a, later(120));

    // Assert
    expect(next.moved + next.kept).toBe(0);
    expect(await columnsOf(order)).toMatchObject({ assigneeId: second.administratorId, hops: 3, flagged: true });
    expect((await kit.assignmentOf(order)).events).toHaveLength(1);
    const outbox = await kit.sql(
      `SELECT topic, "aggregateId", payload FROM outbox_event WHERE "aggregateId" = $1 AND topic = $2`,
      [order, 'order.assignment_flagged'],
    );
    expect(outbox).toEqual([
      {
        topic: 'order.assignment_flagged',
        aggregateId: order,
        payload: { codOrderId: order, storeId: a.stores[0].id, hops: 3 },
      },
    ]);
  });

  it('skips a business in mode nobody', async () => {
    // Arrange
    const { a } = fixtures;
    await settle(a, { ...RECLAIM_ON, mode: 'nobody' });
    const order = await heldOrder(a, first, ago(600));

    // Act
    await reclaim(a, NOW);

    // Assert
    expect(await columnsOf(order)).toMatchObject({ assigneeId: first.administratorId, hops: 0 });
  });

  it('handles each business with its own settings and members only, and a second run moves nothing', async () => {
    // Arrange: A reclaims after 30 minutes, B after 60
    const { a, b } = fixtures;
    await settle(b, { ...RECLAIM_ON, reclaimMinutes: 60 });
    const inA = await heldOrder(a, first, ago(45));
    const youngInB = await heldOrder(b, foreign, ago(45));
    const oldInB = await heldOrder(b, foreign, ago(90));
    const service = server.app.get(ReclaimService);

    // Act
    const firstRun = await service.run(NOW);
    const secondRun = await service.run(NOW);

    // Assert
    expect(firstRun).toMatchObject({ moved: 2, kept: 0, flagged: 0, failed: 0 });
    expect(secondRun).toMatchObject({ moved: 0, kept: 0, failed: 0 });
    expect((await columnsOf(inA)).assigneeId).toBe(second.administratorId);
    expect((await columnsOf(youngInB)).assigneeId).toBe(foreign.administratorId);
    expect((await columnsOf(oldInB)).assigneeId).toBe(foreignSecond.administratorId);
  });
});

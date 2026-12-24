import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type BusinessFixture, createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderAssignmentReader } from '../../infrastructure/cod-order-assignment.reader';
import { CodOrderAssignmentWriter } from '../../infrastructure/cod-order-assignment.writer';
import { projectionKit } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 955;
const AGENT = '41';
const OTHER_AGENT = '42';
const AT = new Date('2026-03-01T10:00:00.000Z');
const LATER = new Date('2026-03-01T11:00:00.000Z');
const AUTO = { at: AT, resetHops: false, onlyIfNeverAssigned: true } as const;

/** The assignee writer and reader distribution uses (D4403), on a real Postgres with two businesses. */
describe('cod order assignment', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-assignment');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const writer = (): CodOrderAssignmentWriter => server.app.get(CodOrderAssignmentWriter);
  const reader = (): CodOrderAssignmentReader => server.app.get(CodOrderAssignmentReader);

  /** Runs `work` in one transaction of `business`, as every distribution pick does. */
  const inTransaction = async <T>(business: BusinessFixture, work: (scope: RequestTenantScope) => Promise<T>) => {
    const scope = await kit.scopeOf(business);
    return server.app
      .get(TransactionalConnection)
      .withTransaction(scope.ctx, (ctx) => work(new RequestTenantScope(ctx, scope.businessId)));
  };

  /** Writes assignment columns straight on a seeded row. */
  const setColumns = (id: string, columns: string, values: readonly unknown[]): Promise<unknown> =>
    kit.sql(`UPDATE cod_order SET ${columns} WHERE "id" = $1`, [id, ...values]);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 70_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('assigns a never-assigned order once, and leaves an assigned or unassigned-by-hand order unchanged', async () => {
    // Arrange
    const { a } = fixtures;
    const fresh = await kit.seedOrder(a, a.stores[0]);
    const unassignedByHand = await kit.seedOrder(a, a.stores[0]);
    await setColumns(unassignedByHand.id, '"assignedAt" = $2', [AT]);

    // Act
    const outcomes = await inTransaction(a, async (scope) => [
      await writer().assign(scope, fresh.id, { ...AUTO, assigneeId: AGENT }),
      await writer().assign(scope, fresh.id, { ...AUTO, assigneeId: OTHER_AGENT }),
      await writer().assign(scope, unassignedByHand.id, { ...AUTO, assigneeId: AGENT }),
    ]);

    // Assert
    expect(outcomes).toEqual(['assigned', 'unchanged', 'unchanged']);
    expect(await kit.rowOf(fresh.id)).toMatchObject({ assigneeId: AGENT, assignedAt: AT });
    expect(await kit.rowOf(unassignedByHand.id)).toMatchObject({ assigneeId: null });
  });

  it('clears the hops and the flag on a manual assign, even to the same assignee', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);
    await setColumns(
      order.id,
      '"assigneeId" = $2, "assignedAt" = $3, "assignmentHops" = 3, "assignmentFlagged" = true',
      [AGENT, AT],
    );
    const manual = { assigneeId: AGENT, at: LATER, resetHops: true, onlyIfNeverAssigned: false };

    // Act
    const outcomes = await inTransaction(a, async (scope) => [
      await writer().assign(scope, order.id, manual),
      await writer().assign(scope, order.id, manual),
    ]);

    // Assert
    expect(outcomes).toEqual(['assigned', 'unchanged']);
    expect(await kit.rowOf(order.id)).toMatchObject({
      assigneeId: AGENT,
      assignedAt: LATER,
      assignmentHops: 0,
      assignmentFlagged: false,
    });
  });

  it('leaves a never-assigned order alone on an unassign, so the automatic path still assigns it (#586)', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    const unassigned = await inTransaction(a, (scope) =>
      writer().assign(scope, order.id, { assigneeId: null, at: AT, resetHops: true, onlyIfNeverAssigned: false }),
    );
    const untouched = await kit.rowOf(order.id);
    const auto = await inTransaction(a, (scope) => writer().assign(scope, order.id, { ...AUTO, assigneeId: AGENT }));

    // Assert
    expect([unassigned, auto]).toEqual(['unchanged', 'assigned']);
    expect(untouched).toMatchObject({ assigneeId: null, assignedAt: null });
  });

  it('stamps an unassign, so the automatic path leaves the order alone afterwards (m10)', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);
    await setColumns(order.id, '"assigneeId" = $2, "assignedAt" = $3', [AGENT, LATER]);

    // Act
    const outcomes = await inTransaction(a, async (scope) => [
      await writer().assign(scope, order.id, { assigneeId: null, at: AT, resetHops: true, onlyIfNeverAssigned: false }),
      await writer().assign(scope, order.id, { ...AUTO, assigneeId: AGENT }),
    ]);

    // Assert
    expect(outcomes).toEqual(['assigned', 'unchanged']);
    expect(await kit.rowOf(order.id)).toMatchObject({ assigneeId: null, assignedAt: AT });
  });

  it('restarts the clock on a reclaim that keeps the assignee (B3)', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);
    await setColumns(order.id, '"assigneeId" = $2, "assignedAt" = $3', [AGENT, AT]);

    // Act
    await inTransaction(a, (scope) =>
      writer().markReclaim(scope, order.id, { assigneeId: AGENT, hops: 1, flagged: false, at: LATER }),
    );

    // Assert
    expect(await kit.rowOf(order.id)).toMatchObject({
      assigneeId: AGENT,
      assignedAt: LATER,
      assignmentHops: 1,
      assignmentFlagged: false,
    });
  });

  it('records who touched the order last and when', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);

    // Act
    await writer().touch(await kit.scopeOf(a), order.id, 7, LATER);

    // Assert
    expect(await kit.rowOf(order.id)).toMatchObject({ lastTouchedAt: LATER, lastTouchedById: 7 });
  });

  it('counts Pending and Scheduled orders per assignee, never Confirmed, spam or another business', async () => {
    // Arrange
    const { a, b } = fixtures;
    const spam = await kit.seedOrder(a, a.stores[0]);
    const held = [
      await kit.seedOrder(a, a.stores[0]),
      await kit.seedOrder(a, a.stores[1], { status: 'Scheduled' }),
      await kit.seedOrder(a, a.stores[0], { status: 'Confirmed' }),
      await kit.seedOrder(b, b.stores[0]),
      spam,
    ];
    for (const order of held) await setColumns(order.id, '"assigneeId" = $2', ['51']);
    await setColumns(spam.id, '"isSpam" = true', []);

    // Act
    const counts = await reader().openCountsByAssignee(await kit.scopeOf(a), ['51', '52']);

    // Assert
    expect([...counts]).toEqual([
      ['51', 2],
      ['52', 0],
    ]);
  });

  it('offers Pending, unflagged orders whose clock started before the cutoff, by the later of assigned and touched', async () => {
    // Arrange
    const { a, b } = fixtures;
    const cutoff = new Date('2026-02-01T00:00:00.000Z');
    const touchedLate = await kit.seedOrder(a, a.stores[0]);
    const placedEarly = await kit.seedOrder(a, a.stores[0]);
    const assignedEarly = await kit.seedOrder(a, a.stores[1]);
    const scheduled = await kit.seedOrder(a, a.stores[0], { status: 'Scheduled' });
    const flagged = await kit.seedOrder(a, a.stores[0]);
    const foreign = await kit.seedOrder(b, b.stores[0]);
    for (const order of [touchedLate, placedEarly, assignedEarly, scheduled, flagged, foreign]) {
      await setColumns(order.id, '"assigneeId" = $2', ['61']);
    }
    await setColumns(touchedLate.id, '"assignedAt" = $2, "lastTouchedAt" = $3', [
      new Date('2026-01-10T00:00:00.000Z'),
      LATER,
    ]);
    await setColumns(assignedEarly.id, '"assignedAt" = $2', [new Date('2026-01-05T00:00:00.000Z')]);
    await setColumns(flagged.id, '"assignmentFlagged" = true', []);
    const ids = new Set([touchedLate, placedEarly, assignedEarly, scheduled, flagged].map((order) => order.id));

    // Act
    const candidates = await reader().reclaimCandidates(await kit.scopeOf(a), cutoff, 50);

    // Assert
    expect(
      candidates.filter((candidate) => ids.has(candidate.codOrderId) || candidate.codOrderId === foreign.id),
    ).toEqual([
      { codOrderId: placedEarly.id, assigneeId: '61' },
      { codOrderId: assignedEarly.id, assigneeId: '61' },
    ]);
  });

  it("reads an order's facts with its distinct product ids, locked in a transaction", async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);
    for (const [line, productId] of [
      ['79001', '4'],
      ['79002', '3'],
      ['79003', null],
    ] as const) {
      await kit.sql(
        `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "productId", "quantity",
           "unitPrice", "totalPrice", "offerIds") VALUES ($1, $2, $3, $4, 8, $5, 1, 100, 100, '{}')`,
        [line, a.businessId, a.stores[0].id, order.id, productId],
      );
    }

    // Act
    const facts = await inTransaction(a, (scope) => reader().factsOf(scope, order.id, { lock: true }));

    // Assert
    expect(facts).toMatchObject({
      codOrderId: order.id,
      storeId: a.stores[0].id,
      status: 'Pending',
      isSpam: false,
      assigneeId: null,
      assignedAt: null,
      hops: 0,
      flagged: false,
      wilayaCode: '16',
      source: 'storefront',
      total: 9100,
    });
    expect([...(facts?.productIds ?? [])].sort()).toEqual(['3', '4']);
  });

  it("never reads, writes or counts business B's order from business A's scope", async () => {
    // Arrange
    const { a, b } = fixtures;
    const foreign = await kit.seedOrder(b, b.stores[0]);
    const flaggedInABefore = await reader().flaggedOpenCount(await kit.scopeOf(a));
    await setColumns(foreign.id, '"assignmentFlagged" = true, "assigneeId" = $2', [OTHER_AGENT]);
    const before = await kit.rowOf(foreign.id);

    // Act
    const seen = await inTransaction(a, async (scope) => ({
      facts: await reader().factsOf(scope, foreign.id, { lock: true }),
      assign: await writer().assign(scope, foreign.id, { ...AUTO, assigneeId: AGENT }),
      manual: await writer().assign(scope, foreign.id, { ...AUTO, onlyIfNeverAssigned: false, assigneeId: AGENT }),
      counts: await reader().openCountsByAssignee(scope, [OTHER_AGENT]),
    }));
    await writer().touch(await kit.scopeOf(a), foreign.id, 7, LATER);
    await inTransaction(a, (scope) =>
      writer().markReclaim(scope, foreign.id, { assigneeId: AGENT, hops: 1, flagged: false, at: LATER }),
    );
    const flaggedInA = await reader().flaggedOpenCount(await kit.scopeOf(a));

    // Assert
    expect(seen).toEqual({
      facts: undefined,
      assign: 'not-found',
      manual: 'not-found',
      counts: new Map([[OTHER_AGENT, 0]]),
    });
    expect(await kit.rowOf(foreign.id)).toEqual(before);
    expect(flaggedInA).toBe(flaggedInABefore);
    expect(await reader().flaggedOpenCount(await kit.scopeOf(b))).toBeGreaterThanOrEqual(1);
  });

  it("counts the business's open orders nobody holds", async () => {
    // Arrange
    const { b } = fixtures;
    const before = await reader().unassignedOpenCount(await kit.scopeOf(b));
    const open = await kit.seedOrder(b, b.stores[1]);
    await kit.seedOrder(b, b.stores[1], { status: 'Confirmed' });
    const held = await kit.seedOrder(b, b.stores[1]);
    await setColumns(held.id, '"assigneeId" = $2', [AGENT]);

    // Act
    const after = await reader().unassignedOpenCount(await kit.scopeOf(b));

    // Assert
    expect(open.id).toBeDefined();
    expect(after - before).toBe(1);
  });
});

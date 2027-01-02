import { ReclaimService } from '@cod/plugin-distribution';
import { DISTRIBUTION_DEFAULTS, DISTRIBUTION_ROUTES as R, type SavedAssignmentSettings } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptedOf } from '../isolation/intake-world';
import { restAs, type SpamBusiness, spamSuite, submitFrom } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';
import { until } from './support/valkey-loss';

const BOOT_TIMEOUT_MS = 300_000;
const ASSIGN_TIMEOUT_MS = 60_000;

/**
 * Order distribution through the full server (P4.S4 Task 6, D4411, D4416): a storefront order in A is handed out by
 * the `order.placed` consumer, A's owner reassigns it by hand, and B's owner reaches none of it.
 */
describe('P4 order distribution', () => {
  const world = spamSuite('p4-distribution', E2E_PORTS.p4Distribution);
  let a: SpamBusiness;
  let b: SpamBusiness;
  const ownerIdOf = async (business: SpamBusiness): Promise<string> => {
    const [row] = await world.sql<{ id: string }>(
      'SELECT id::text AS id FROM administrator WHERE "emailAddress" = $1',
      [business.stores[0].ownerEmail],
    );
    if (row === undefined) throw new Error(`no owner for ${business.label}`);
    return row.id;
  };
  const assignmentRows = (codOrderId: string) =>
    world.sql<{ actorKind: string; payload: Record<string, unknown> }>(
      `SELECT "actorKind", payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment' ORDER BY "occurredAt"`,
      [codOrderId],
    );

  beforeAll(async () => {
    ({ a, b } = await world.init());
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await world.destroy();
  });

  const saveSettings = async (settings: object) => {
    const read = await restAs(world, a.owner, a.stores[0], { method: 'GET', path: R.settings });
    const { updatedAt } = read.body as SavedAssignmentSettings;
    const body = { ...settings, expectedUpdatedAt: updatedAt };
    return restAs(world, a.owner, a.stores[0], { method: 'PUT', path: R.settings, body });
  };

  it("hands A's storefront order out evenly, lets A's owner reassign it, and gives B's owner not-found", async () => {
    // Arrange
    const settings = { ...DISTRIBUTION_DEFAULTS, mode: 'evenly' };
    const saved = await saveSettings(settings);
    const { id } = acceptedOf(await submitFrom(world, a.stores[0], { phone: '0661000201' }));
    const auto = await until(
      async () => ((await assignmentRows(id)).length === 1 ? (await assignmentRows(id))[0] : undefined),
      ASSIGN_TIMEOUT_MS,
    );
    const owner = await ownerIdOf(a);

    // Act
    const byB = await restAs(world, b.owner, b.stores[0], {
      method: 'POST',
      path: R.assignee,
      body: { orderIds: [id], assigneeId: await ownerIdOf(b) },
    });
    const byA = await restAs(world, a.owner, a.stores[0], {
      method: 'POST',
      path: R.assignee,
      body: { orderIds: [id], assigneeId: null },
    });

    // Assert
    expect(saved.status).toBe(200);
    expect(auto).toMatchObject({
      actorKind: 'system',
      payload: { how: 'auto', reason: 'evenly', toAssigneeId: owner },
    });
    expect([byB.status, byB.body]).toEqual([200, { results: [{ orderId: id, outcome: 'not-found' }] }]);
    expect([byA.status, byA.body]).toEqual([200, { results: [{ orderId: id, outcome: 'assigned' }] }]);
    const rows = await assignmentRows(id);
    expect(rows.map((row) => [row.actorKind, row.payload['reason']])).toEqual([
      ['system', 'evenly'],
      ['staff', 'unassigned'],
    ]);
  });

  it("reclaims A's stale order by A's settings and leaves B's order alone (D4415)", async () => {
    // Arrange: Sunday 2026-06-07 11:00 in Algiers; A reclaims after 30 working minutes, B has reclaim off
    const now = new Date('2026-06-07T10:00:00.000Z');
    const settings = { ...DISTRIBUTION_DEFAULTS, mode: 'evenly', reclaimMinutes: 30 };
    await saveSettings(settings);
    const inA = acceptedOf(await submitFrom(world, a.stores[0], { phone: '0661000202' })).id;
    const inB = acceptedOf(await submitFrom(world, b.stores[0], { phone: '0661000203' })).id;
    await until(async () => ((await assignmentRows(inA)).length === 1 ? true : undefined), ASSIGN_TIMEOUT_MS);
    const hourBefore = new Date(now.getTime() - 60 * 60_000);
    const holdSince = (codOrderId: string, holder: string) =>
      world.sql('UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = $3 WHERE "id" = $1', [
        codOrderId,
        holder,
        hourBefore,
      ]);
    await holdSince(inA, await ownerIdOf(a));
    await holdSince(inB, await ownerIdOf(b));

    // Act
    const run = await world.server.app.get(ReclaimService).run(now);

    // Assert: A's owner is A's only member, so the order is kept with a hop
    expect(run).toMatchObject({ kept: 1, failed: 0 });
    const rows = await assignmentRows(inA);
    expect(rows.at(-1)).toMatchObject({ actorKind: 'system', payload: { reason: 'reclaim-kept', hop: 1 } });
    expect(await assignmentRows(inB)).toEqual([]);
  });
});

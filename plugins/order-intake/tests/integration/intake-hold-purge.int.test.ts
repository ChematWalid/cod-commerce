import { randomUUID } from 'node:crypto';
import type { StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { IntakeHoldPurgeService } from '../../application/intake-hold-purge.service';
import { INTAKE_HOLD_RETENTION_DAYS } from '../../domain/constants';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { intakeSuite, sql } from './order-intake-http-kit';

const suite = intakeSuite(951, 'test-intake-hold-purge');
const DAY_MS = 86_400_000;
const PURGE_BUDGET_MS = 60_000;
/** Snowflake-sized ids for planted rows. */
let plantedId = 9_100_000_000_000_000_000n;

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** Plants a hold of `store` held `daysAgo` days ago, expiring the retention after that; answers its quote hash. */
async function plantHold(store: StoreFixture, businessId: string, daysAgo: number): Promise<string> {
  const quoteHash = randomUUID();
  const heldAt = new Date(Date.now() - daysAgo * DAY_MS);
  const expiresAt = new Date(heldAt.getTime() + INTAKE_HOLD_RETENTION_DAYS * DAY_MS);
  plantedId += 1n;
  await sql(
    suite.app,
    `INSERT INTO intake_hold ("id", "businessId", "storeId", "quoteHash", "deviceId", "reasons", "signals",
       "draft", "answer", "expiresAt", "createdAt")
     VALUES ($1, $2, $3, $4, gen_random_uuid(), '{JUNK_PHONE}', '{}', '{}', '{}', $5, $6)`,
    [String(plantedId), businessId, store.id, quoteHash, expiresAt, heldAt],
  );
  return quoteHash;
}

const holdsOf = (quoteHash: string): Promise<{ id: string }[]> =>
  sql(suite.app, 'SELECT id::text AS id FROM intake_hold WHERE "quoteHash" = $1', [quoteHash]);

describe('the intake hold purge (D4515)', () => {
  it("deletes only each business's holds past their 30-day expiry and keeps the rest", async () => {
    // Arrange
    const old = [
      await plantHold(storeA(), suite.fixtures.a.businessId, INTAKE_HOLD_RETENTION_DAYS + 1),
      await plantHold(storeB(), suite.fixtures.b.businessId, INTAKE_HOLD_RETENTION_DAYS + 1),
    ];
    const recent = [
      await plantHold(storeA(), suite.fixtures.a.businessId, INTAKE_HOLD_RETENTION_DAYS - 1),
      await plantHold(storeB(), suite.fixtures.b.businessId, 0),
    ];
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const run = { now: new Date(), deadline: new Date(Date.now() + PURGE_BUDGET_MS), clock: () => new Date() };

    // Act
    const outcome = await suite.app.get(IntakeHoldPurgeService).purge(asOperationContext(ctx), run);

    // Assert
    expect(outcome.deleted).toBeGreaterThanOrEqual(2);
    expect(outcome.unfinished).toBe(0);
    for (const quoteHash of old) expect(await holdsOf(quoteHash)).toEqual([]);
    for (const quoteHash of recent) expect(await holdsOf(quoteHash)).toHaveLength(1);
  });
});

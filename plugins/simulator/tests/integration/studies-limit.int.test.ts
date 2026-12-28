import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { IDEMPOTENCY_KEY_HEADER, SIMULATION_ERROR_CODES as C, toBusinessId } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { STUDIES_LOCK, type StudiesLock } from '../../application/ports/studies.port';
import { MAX_STUDIES } from '../../domain/constants';
import { INPUTS } from '../fakes/studies-world';
import { pathOf, R, refusalOf, simulatorKit, simulatorTestEnvironment } from './simulator-kit';

const environment = simulatorTestEnvironment(937, { plugin: RbacPlugin, activityLog: ACTIVITY_LOG_SCHEMA });
const kit = simulatorKit(environment);
const { rest, sql } = kit;
const LOCK_WAIT_TIMEOUT_MS = 30_000;
const LAMP = { name: 'Desk lamp', inputs: INPUTS };
const INSERT_STUDIES = `INSERT INTO cod_simulation ("id", "businessId", "name", "inputs", "idempotencyKey", "bodyHash", "createdAt", "updatedAt")
  SELECT $4::int + n, $1, 'Filler ' || n, $2::jsonb, gen_random_uuid(), '', now(), now() FROM generate_series(1, $3::int) AS n`;
let businesses: TwoBusinesses;

beforeAll(async () => {
  await environment.server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  businesses = await createTwoBusinesses(environment.adminClient);
});

afterAll(async () => {
  await environment.server.destroy();
});

function manualPromise(): { readonly promise: Promise<void>; readonly resolveIt: () => void } {
  let resolveIt = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    resolveIt = resolve;
  });
  return { promise, resolveIt };
}

async function heldLock(businessId: string): Promise<{ release: () => Promise<void> }> {
  const { app } = environment.server;
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  const scope = new RequestTenantScope(ctx, toBusinessId(businessId));
  const taken = manualPromise();
  const freed = manualPromise();
  const holding = app.get<StudiesLock>(STUDIES_LOCK).exclusively(scope, async () => {
    taken.resolveIt();
    await freed.promise;
  });
  await Promise.race([taken.promise, holding]);
  return {
    release: async () => {
      freed.resolveIt();
      await holding;
    },
  };
}

const untilWaiting = (count: number): Promise<void> =>
  vi.waitFor(
    async () => {
      const waiting = await sql(
        `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'`,
      );
      expect(waiting).toHaveLength(count);
    },
    { timeout: LOCK_WAIT_TIMEOUT_MS },
  );

describe('the limit of studies per business', () => {
  it('lets one of a create and a copy racing for the last place through, and never holds up another business', async () => {
    const { a, b } = businesses;
    await sql(INSERT_STUDIES, [a.businessId, JSON.stringify(INPUTS), MAX_STUDIES - 1, 0]);
    const lock = await heldLock(a.businessId);

    try {
      await kit.asOwner(b);
      const ofOther = await rest('POST', R.list, LAMP);
      await kit.asOwner(a);
      const racing = Promise.all([
        rest('POST', R.list, LAMP),
        rest('POST', pathOf(R.duplicate, '1'), { name: 'Copy' }),
      ]);
      await untilWaiting(2);
      await lock.release();
      const answers = await racing;
      const listed = await rest('GET', R.list);
      const next = await rest('POST', R.list, LAMP);

      expect(ofOther.status).toBe(201);
      expect(answers.map(({ status }) => status).toSorted((x, y) => x - y)).toEqual([201, 409]);
      expect(listed.body).toHaveLength(MAX_STUDIES);
      expect(refusalOf(next)).toEqual([409, C.FULL]);
    } finally {
      await lock.release();
    }
  });
});

describe('a create or a copy sent twice at the same moment', () => {
  it('takes the last place once, answers both with the same study and records one entry', async () => {
    const { a } = await createTwoBusinesses(environment.adminClient);
    await kit.asOwner(a);
    const source = (await rest('POST', R.list, LAMP)).body as { id: string };
    await sql(INSERT_STUDIES, [a.businessId, JSON.stringify(INPUTS), MAX_STUDIES - 3, MAX_STUDIES]);

    for (const [path, body] of [
      [R.list, LAMP],
      [pathOf(R.duplicate, source.id), { name: 'Copy' }],
    ] as const) {
      const headers = { [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
      const lock = await heldLock(a.businessId);
      try {
        const racing = Promise.all([rest('POST', path, body, headers), rest('POST', path, body, headers)]);
        await untilWaiting(2);
        await lock.release();
        const [first, second] = await racing;

        expect(first.status).toBe(201);
        expect(second).toEqual(first);
        const entries = await sql(`SELECT 1 FROM activity_log WHERE "businessId" = $1 AND "entityId" = $2`, [
          a.businessId,
          (first.body as { id: string }).id,
        ]);
        expect(entries).toHaveLength(1);
      } finally {
        await lock.release();
      }
    }
    expect((await rest('GET', R.list)).body).toHaveLength(MAX_STUDIES);
  });
});

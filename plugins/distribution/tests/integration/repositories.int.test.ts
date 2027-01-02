import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin } from '@cod/plugin-tenancy';
import { type AssignmentRuleDraft, DISTRIBUTION_DEFAULTS, toBusinessId, toSnowflake } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, TransactionalConnection, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AssignmentRuleRepository } from '../../infrastructure/assignment-rule.repository';
import { AssignmentSettingsRepository } from '../../infrastructure/assignment-settings.repository';
import { DISTRIBUTION_ENTITIES } from '../../infrastructure/distribution-entities';
import { DistributionLockOutsideTransactionError, PgDistributionLock } from '../../infrastructure/pg-distribution-lock';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const BOOT_TIMEOUT_MS = 240_000;
const BUSINESS_A = '9590001';
const BUSINESS_B = '9590002';
const BUSINESS_C = '9590003';

/**
 * Distribution's tables and stores alone: the plugin itself imports the order and team modules, whose whole chain
 * these repositories do not need.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: DISTRIBUTION_ENTITIES,
  providers: [AssignmentSettingsRepository, AssignmentRuleRepository, PgDistributionLock],
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a test module is its metadata
class DistributionStoresTestPlugin {}

const { server } = createPluginTestEnvironment({
  plugins: [
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId: 959 }),
    DistributionStoresTestPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});

const DRAFT: AssignmentRuleDraft = {
  name: 'Big orders',
  enabled: true,
  conditions: { totalAbove: 10_000 },
  targetIds: [toSnowflake('11'), toSnowflake('12')],
};

const scopeOf = async (business: string): Promise<RequestTenantScope> =>
  new RequestTenantScope(
    await server.app.get(RequestContextService).create({ apiType: 'admin' }),
    toBusinessId(business),
  );

const settings = (): AssignmentSettingsRepository => server.app.get(AssignmentSettingsRepository);
const rules = (): AssignmentRuleRepository => server.app.get(AssignmentRuleRepository);

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

describe('assignment settings repository (D4405)', () => {
  it('saves one business-wide row per business and keeps the turn pointer on a later save (m9)', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const inTurn = { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' as const, reclaimMinutes: 30 };

    // Act
    const before = await settings().find(scope);
    const savedAt = await settings().save(scope, inTurn);
    await settings().savePointer(scope, '12');
    const handedOut = await settings().find(scope);
    await settings().save(scope, { ...inTurn, maxHops: 5 });
    const after = await settings().find(scope);

    // Assert
    expect(before).toBeNull();
    expect(handedOut).toEqual({ settings: inTurn, turnPointer: '12', updatedAt: savedAt });
    expect(after).toMatchObject({ settings: { ...inTurn, maxHops: 5 }, turnPointer: '12' });
    const rows = await server.app
      .get(TransactionalConnection)
      .rawConnection.query<{ storeId: string | null }[]>(
        'SELECT "storeId" FROM assignment_settings WHERE "businessId" = $1',
        [BUSINESS_A],
      );
    expect(rows).toEqual([{ storeId: null }]);
  });

  it("never reads or moves business A's settings from business B's scope", async () => {
    // Arrange
    const scopeB = await scopeOf(BUSINESS_B);

    // Act
    const seen = await settings().find(scopeB);
    await settings().savePointer(scopeB, '99');

    // Assert
    expect(seen).toBeNull();
    expect((await settings().find(await scopeOf(BUSINESS_A)))?.turnPointer).toBe('12');
    expect(await settings().find(scopeB)).toMatchObject({ settings: DISTRIBUTION_DEFAULTS, turnPointer: '99' });
  });

  it('waits for a concurrent first save of the business, then updates that row inside its own transaction', async () => {
    // Arrange: the first save inserted the row and holds its transaction open
    const scope = await scopeOf(BUSINESS_C);
    const inTurn = { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' as const };
    const connection = server.app.get(TransactionalConnection);
    const inTx = (work: (txScope: RequestTenantScope) => Promise<unknown>): Promise<unknown> =>
      connection.withTransaction(scope.ctx, (ctx) => work(new RequestTenantScope(ctx, scope.businessId)));
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let inserted = (): void => undefined;
    const firstInserted = new Promise<void>((resolve) => (inserted = resolve));
    const first = inTx(async (txScope) => {
      await settings().savePointer(txScope, '21');
      inserted();
      await held;
    });
    await firstInserted;

    // Act: the second save blocks on the business's unique index until the first commits
    const second = inTx((txScope) => settings().save(txScope, inTurn));
    await untilATransactionWaits();
    release();
    await Promise.all([first, second]);

    // Assert
    expect(await settings().find(scope)).toMatchObject({ settings: inTurn, turnPointer: '21' });
  });
});

/** Resolves once a backend of this database waits on another transaction (here: on the unique index). */
async function untilATransactionWaits(timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const raw = server.app.get(TransactionalConnection).rawConnection;
  while (Date.now() < deadline) {
    const [row] = await raw.query<{ waiting: number }[]>(
      "SELECT count(*)::int AS waiting FROM pg_locks WHERE NOT granted AND locktype = 'transactionid'",
    );
    if ((row?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('No transaction started waiting');
}

describe('assignment rule repository (D4406)', () => {
  it('lists rules by position after a renumber, and updates and deletes by id', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const first = await rules().insert(scope, DRAFT, 0);
    const second = await rules().insert(scope, { ...DRAFT, name: 'Oran' }, 1);

    // Act
    await rules().renumber(scope, [second.id, first.id]);
    const updated = await rules().update(scope, first.id, { ...DRAFT, enabled: false });
    const listed = await rules().list(scope);
    const deleted = await rules().delete(scope, second.id);

    // Assert
    expect(listed.map((rule) => [rule.name, rule.position])).toEqual([
      ['Oran', 0],
      ['Big orders', 1],
    ]);
    expect(updated).toEqual({ ...DRAFT, enabled: false, id: first.id, position: 1 });
    expect(deleted).toBe(true);
    expect((await rules().list(scope)).map((rule) => rule.id)).toEqual([first.id]);
  });

  it("never lists, updates, renumbers or deletes business A's rule from business B's scope", async () => {
    // Arrange
    const scopeA = await scopeOf(BUSINESS_A);
    const scopeB = await scopeOf(BUSINESS_B);
    const own = await rules().insert(scopeA, { ...DRAFT, name: 'Owned' }, 7);

    // Act
    const listed = await rules().list(scopeB);
    const updated = await rules().update(scopeB, own.id, { ...DRAFT, name: 'Taken' });
    await rules().renumber(scopeB, [own.id]);
    const deleted = await rules().delete(scopeB, own.id);

    // Assert
    expect(listed).toEqual([]);
    expect([updated, deleted]).toEqual([null, false]);
    expect((await rules().list(scopeA)).find((rule) => rule.id === own.id)).toMatchObject({
      name: 'Owned',
      position: 7,
    });
  });

  it('finds nothing for an id that is not a snowflake', async () => {
    // Act
    const scope = await scopeOf(BUSINESS_A);

    // Assert
    expect(await rules().update(scope, 'x1', DRAFT)).toBeNull();
    expect(await rules().delete(scope, 'x1')).toBe(false);
  });
});

describe('distribution business lock (D4410)', () => {
  it('throws outside a transaction', async () => {
    // Act
    const attempt = server.app.get(PgDistributionLock).lockBusiness(await scopeOf(BUSINESS_A));

    // Assert
    await expect(attempt).rejects.toBeInstanceOf(DistributionLockOutsideTransactionError);
  });

  it('is taken inside a transaction', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);

    // Act
    const taken = server.app
      .get(TransactionalConnection)
      .withTransaction(scope.ctx, (ctx) =>
        server.app.get(PgDistributionLock).lockBusiness(new RequestTenantScope(ctx, scope.businessId)),
      );

    // Assert
    await expect(taken).resolves.toBeUndefined();
  });
});

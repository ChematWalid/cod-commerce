import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  TenancyPlugin,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type SpamSettingsInput, toBusinessId, toStoreId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, TransactionalConnection, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AllowedPhoneEntity } from '../../infrastructure/allowed-phone.entity';
import { SPAM_ENTITIES } from '../../infrastructure/spam-entities';
import { TypeOrmSpamList } from '../../infrastructure/spam-list.repository';
import { SpamSettingsEntity } from '../../infrastructure/spam-settings.entity';
import { TypeOrmSpamSettings } from '../../infrastructure/spam-settings.repository';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const SNOWFLAKE_WORKER_ID = 996;
const BOOT_TIMEOUT_MS = 120_000;
const PHONE = '+213555123456';
const STORE = toStoreId('9301');
const FIRST: SpamSettingsInput = {
  level: 'standard',
  summaryEnabled: false,
  summaryTime: '20:00',
  timezone: 'Africa/Algiers',
};
const SECOND: SpamSettingsInput = {
  level: 'strict',
  summaryEnabled: true,
  summaryTime: '21:30',
  timezone: 'Africa/Algiers',
};

/** The spam tables alone, as `spam-tables.int.test.ts` does: the plugin's own chain is not needed. */
@VendurePlugin({ imports: [PluginCommonModule], entities: SPAM_ENTITIES })
// A Vendure plugin is a decorated class; this one only registers the tables.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
class SpamTablesTestPlugin {}

const { server } = createPluginTestEnvironment({
  plugins: [
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({
      redisUrl: TEST_REDIS_URL,
      platformDomain: 'localhost',
      snowflakeWorkerId: SNOWFLAKE_WORKER_ID,
    }),
    SpamTablesTestPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});

/** Resolves once a backend runs an insert into `table` and waits on a lock (here: the unique index of the first save). */
async function untilAnInsertWaits(table: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  const raw = server.app.get(TransactionalConnection).rawConnection;
  while (Date.now() < deadline) {
    const [row] = await raw.query<{ waiting: number }[]>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE wait_event_type = 'Lock' AND pid <> pg_backend_pid() AND query ILIKE $1`,
      [`INSERT INTO "${table}"%`],
    );
    if ((row?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('No transaction started waiting');
}

/** The spam settings and list saves (#530): one atomic upsert each, correct inside a transaction too. */
describe('spam settings and list upserts', () => {
  let a: RequestTenantScope;
  let b: RequestTenantScope;
  const connection = () => server.app.get(TransactionalConnection);
  const settings = () =>
    new TypeOrmSpamSettings(
      server.app.get(TenantRepositoryFactory),
      connection(),
      server.app.get(SNOWFLAKE_ID_GENERATOR),
    );
  const allowed = () =>
    new TypeOrmSpamList(
      server.app.get(TenantRepositoryFactory).for(AllowedPhoneEntity),
      'phoneE164',
      server.app.get(SNOWFLAKE_ID_GENERATOR),
      { connection: connection(), entity: AllowedPhoneEntity },
    );
  const inTx = <T>(scope: RequestTenantScope, work: (txScope: RequestTenantScope) => Promise<T>): Promise<T> =>
    connection().withTransaction(scope.ctx, (ctx) => work(new RequestTenantScope(ctx, scope.businessId)));

  /** Runs `first` in a transaction that stays open, `second` in another; the second waits, then both commit. */
  async function racing<T>(
    scope: RequestTenantScope,
    table: string,
    first: (txScope: RequestTenantScope) => Promise<unknown>,
    second: (txScope: RequestTenantScope) => Promise<T>,
  ): Promise<T> {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    let written = (): void => undefined;
    const firstWrote = new Promise<void>((resolve) => (written = resolve));
    const open = inTx(scope, async (txScope) => {
      await first(txScope);
      written();
      await held;
    });
    await firstWrote;
    const waiting = inTx(scope, second);
    await untilAnInsertWaits(table);
    release();
    const [, answer] = await Promise.all([open, waiting]);
    return answer;
  }

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    a = new RequestTenantScope(ctx, toBusinessId('9301'));
    b = new RequestTenantScope(ctx, toBusinessId('9302'));
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it("waits for a concurrent first save of the store's settings, then keeps one row with the second's values", async () => {
    // Act
    await racing(
      a,
      'spam_settings',
      (tx) => settings().save(tx, STORE, FIRST),
      (tx) => settings().save(tx, STORE, SECOND),
    );

    // Assert
    expect(await settings().find(a, STORE)).toEqual(SECOND);
    expect(await server.app.get(TenantRepositoryFactory).for(SpamSettingsEntity).count(a)).toBe(1);
  });

  it("keeps the summary's last day when settings are saved again, and never touches another business's row", async () => {
    // Arrange
    await settings().save(b, STORE, FIRST);
    await connection().rawConnection.query(
      `UPDATE spam_settings SET "lastSummaryOn" = '2026-12-01' WHERE "businessId" = $1`,
      [a.businessId],
    );

    // Act
    await settings().save(a, STORE, FIRST);

    // Assert
    const [row] = await connection().rawConnection.query<{ lastSummaryOn: string | null }[]>(
      `SELECT to_char("lastSummaryOn", 'YYYY-MM-DD') AS "lastSummaryOn" FROM spam_settings WHERE "businessId" = $1`,
      [a.businessId],
    );
    expect(row?.lastSummaryOn).toBe('2026-12-01');
    expect(await settings().find(a, STORE)).toEqual(FIRST);
    expect(await settings().find(b, STORE)).toEqual(FIRST);
  });

  it('waits for a concurrent add of the same phone, then answers the winner with one row', async () => {
    // Act
    const loser = await racing(
      a,
      'spam_allowed_phone',
      (tx) => allowed().add(tx, PHONE),
      (tx) => allowed().add(tx, PHONE),
    );

    // Assert
    expect(loser.value).toBe(PHONE);
    expect(await allowed().count(a)).toBe(1);
    expect((await allowed().find(a, PHONE))?.id).toBe(loser.id);
  });

  it("lets another business add the same phone, and never shows it the first one's entries", async () => {
    // Act
    const other = await allowed().add(b, PHONE);

    // Assert
    expect(other.value).toBe(PHONE);
    expect(await allowed().count(b)).toBe(1);
    expect((await allowed().list(b, { limit: 10 })).map((entry) => entry.id)).toEqual([other.id]);
    expect(await allowed().count(a)).toBe(1);
  });
});

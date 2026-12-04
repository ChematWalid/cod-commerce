import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AllowedPhoneEntity } from '../../infrastructure/allowed-phone.entity';
import { SpamBlockEntity } from '../../infrastructure/spam-block.entity';
import { SPAM_ENTITIES } from '../../infrastructure/spam-entities';
import { SpamSettingsEntity } from '../../infrastructure/spam-settings.entity';
import { TrustedDeviceEntity } from '../../infrastructure/trusted-device.entity';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
/** One snowflake worker id per spam integration file. */
const SNOWFLAKE_WORKER_ID = 950;
const BOOT_TIMEOUT_MS = 120_000;
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const PHONE = '+213555123456';
const DEVICE = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';
const AT = new Date('2026-12-01T10:00:00Z');

/**
 * The spam tables alone: `SpamPlugin` imports the order intake for its gate (D4501), whose chain these table tests
 * do not need; `entities.test.ts` checks the plugin registers exactly these.
 */
@VendurePlugin({ imports: [PluginCommonModule], entities: SPAM_ENTITIES })
// A Vendure plugin is a decorated class; this one only registers the tables.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
class SpamTablesTestPlugin {}

const { server } = createPluginTestEnvironment({
  plugins: [
    // Tenancy keys its limiter by `req.ip`: these tests send no client address header.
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

const codeOf = (attempt: Promise<unknown>): Promise<unknown> =>
  attempt.then(
    () => undefined,
    (error: unknown) => (error as { driverError?: { code?: unknown } }).driverError?.code,
  );

/** The spam tables through `TenantRepository` (ADR 0002): one business never reads or collides with another's rows. */
describe('spam tables', () => {
  let a: RequestTenantScope;
  let b: RequestTenantScope;
  const repositories = () => server.app.get(TenantRepositoryFactory);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    a = new RequestTenantScope(ctx, toBusinessId('9101'));
    b = new RequestTenantScope(ctx, toBusinessId('9102'));
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it("never shows business A's settings, blocks, trusted devices or allowed numbers to business B", async () => {
    // Arrange
    await repositories().for(SpamSettingsEntity).insert(a, {
      id: '1',
      storeId: '9201',
      level: 'strict',
      summaryEnabled: true,
      summaryTime: '20:00',
      timezone: 'Africa/Algiers',
      lastSummaryOn: null,
    });
    await repositories()
      .for(SpamBlockEntity)
      .insert(a, { id: '2', kind: 'phone', value: PHONE, reason: 'fake_orders', createdAt: AT });
    await repositories().for(TrustedDeviceEntity).insert(a, { id: '3', deviceKey: DEVICE, createdAt: AT });
    await repositories().for(AllowedPhoneEntity).insert(a, { id: '4', phoneE164: PHONE, createdAt: AT });

    // Act
    const countsOf = (scope: RequestTenantScope): Promise<number[]> =>
      Promise.all([
        repositories().for(SpamSettingsEntity).count(scope),
        repositories().for(SpamBlockEntity).count(scope),
        repositories().for(TrustedDeviceEntity).count(scope),
        repositories().for(AllowedPhoneEntity).count(scope),
      ]);
    const inA = await countsOf(a);
    const inB = await countsOf(b);
    const blockSeenByB = await repositories().for(SpamBlockEntity).findOne(b, { id: '2' });

    // Assert
    expect(inA).toEqual([1, 1, 1, 1]);
    expect(inB).toEqual([0, 0, 0, 0]);
    expect(blockSeenByB).toBeNull();
  });

  it('keeps one block per phone in a business, and lets another business block the same phone', async () => {
    // Arrange
    const blocks = repositories().for(SpamBlockEntity);
    const block = { kind: 'phone' as const, value: '+213661000001', reason: 'abusive' as const, createdAt: AT };
    await blocks.insert(a, { id: '11', ...block });

    // Act
    const sameBusiness = await codeOf(blocks.insert(a, { id: '12', ...block }));
    const otherBusiness = await codeOf(blocks.insert(b, { id: '13', ...block }));

    // Assert
    expect(sameBusiness).toBe(UNIQUE_VIOLATION);
    expect(otherBusiness).toBeUndefined();
  });

  it('refuses spam settings without a store', async () => {
    // Act
    const code = await codeOf(
      repositories().for(SpamSettingsEntity).insert(b, {
        id: '21',
        level: 'standard',
        summaryEnabled: false,
        summaryTime: '20:00',
        timezone: 'Africa/Algiers',
      }),
    );

    // Assert
    expect(code).toBe(CHECK_VIOLATION);
  });
});

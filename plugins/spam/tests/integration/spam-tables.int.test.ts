import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  TenancyPlugin,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type SpamRuleDraft, toBusinessId, toStoreId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AllowedPhoneEntity } from '../../infrastructure/allowed-phone.entity';
import { TypeOrmBuyerStanding } from '../../infrastructure/buyer-standing.repository';
import { SpamBlockEntity } from '../../infrastructure/spam-block.entity';
import { SPAM_ENTITIES } from '../../infrastructure/spam-entities';
import { TypeOrmSpamRules } from '../../infrastructure/spam-rule.repository';
import { SpamRuleEntity } from '../../infrastructure/spam-rule.entity';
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
const RULE: SpamRuleDraft = {
  name: 'Big orders',
  enabled: true,
  action: 'spam',
  conditions: [
    { field: 'wilaya', op: 'in_list', value: [16] },
    { field: 'quantity', op: 'gte', value: 5 },
  ],
};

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
  let c: RequestTenantScope;
  const repositories = () => server.app.get(TenantRepositoryFactory);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    a = new RequestTenantScope(ctx, toBusinessId('9101'));
    b = new RequestTenantScope(ctx, toBusinessId('9102'));
    c = new RequestTenantScope(ctx, toBusinessId('9103'));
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

  it('refuses a business-wide list row that names a store', async () => {
    // Act
    const codes = await Promise.all([
      codeOf(
        repositories()
          .for(SpamBlockEntity)
          .insert(b, { id: '31', storeId: '9201', kind: 'phone', value: PHONE, reason: 'abusive', createdAt: AT }),
      ),
      codeOf(
        repositories()
          .for(TrustedDeviceEntity)
          .insert(b, { id: '32', storeId: '9201', deviceKey: DEVICE, createdAt: AT }),
      ),
      codeOf(
        repositories()
          .for(AllowedPhoneEntity)
          .insert(b, { id: '33', storeId: '9201', phoneE164: PHONE, createdAt: AT }),
      ),
    ]);

    // Assert
    expect(codes).toEqual([CHECK_VIOLATION, CHECK_VIOLATION, CHECK_VIOLATION]);
  });

  it('a block beats an allowed number or a trusted device of the same buyer (D4518)', async () => {
    // Arrange
    const phone = '+213661000077';
    const device = '5d0c9a3e-2b7f-4e61-8c1d-9f3a6b2e4c70';
    await repositories().for(AllowedPhoneEntity).insert(c, { id: '41', phoneE164: phone, createdAt: AT });
    await repositories().for(TrustedDeviceEntity).insert(c, { id: '42', deviceKey: device, createdAt: AT });
    await repositories()
      .for(SpamBlockEntity)
      .insert(c, { id: '43', kind: 'device', value: device, reason: 'abusive', createdAt: AT });
    const standing = new TypeOrmBuyerStanding(repositories());

    // Act
    const blocked = await standing.standingOf(c, { phoneE164: phone, deviceKey: device });
    const allowed = await standing.standingOf(c, { phoneE164: phone, deviceKey: DEVICE });

    // Assert
    expect([blocked, allowed]).toEqual(['blocked', 'allowed']);
  });

  it("keeps a store's rules in order and never reads, changes or deletes them from another store or business", async () => {
    // Arrange
    const rules = new TypeOrmSpamRules(
      repositories(),
      server.app.get<SnowflakeIdGeneratorPort>(SNOWFLAKE_ID_GENERATOR),
    );
    const s1 = toStoreId('9211');
    const s2 = toStoreId('9212');
    const first = await rules.insert(a, s1, RULE, 0);
    const second = await rules.insert(a, s1, { ...RULE, name: 'Flag it', action: 'flag' }, 1);
    await rules.insert(a, s2, RULE, 0);

    // Act
    const otherStore = await Promise.all([
      rules.update(a, s2, first.id, { ...RULE, name: 'Taken' }),
      rules.delete(a, s2, first.id),
    ]);
    const otherBusiness = await Promise.all([
      rules.list(b, s1),
      rules.update(b, s1, first.id, { ...RULE, name: 'Taken' }),
      rules.delete(b, s1, first.id),
    ]);
    const notAnId = await Promise.all([rules.update(a, s1, 'x', RULE), rules.delete(a, s1, '1 OR 1=1')]);
    await rules.setPositions(a, s1, [second.id, first.id]);
    const reordered = await rules.list(a, s1);
    const updated = await rules.update(a, s1, first.id, { ...RULE, enabled: false });

    // Assert
    expect(otherStore).toEqual([null, false]);
    expect(otherBusiness).toEqual([[], null, false]);
    expect(notAnId).toEqual([null, false]);
    expect(reordered.map(({ name, position }) => [name, position])).toEqual([
      ['Flag it', 0],
      ['Big orders', 1],
    ]);
    expect(reordered[1]?.conditions).toEqual(RULE.conditions);
    expect(updated).toMatchObject({ id: first.id, enabled: false, position: 1 });
    expect(await rules.delete(a, s1, second.id)).toBe(true);
  });

  it('refuses a spam rule without a store', async () => {
    // Act
    const code = await codeOf(
      repositories()
        .for(SpamRuleEntity)
        .insert(b, { id: '51', ...RULE, position: 0, createdAt: AT, updatedAt: AT }),
    );

    // Assert
    expect(code).toBe(CHECK_VIOLATION);
  });
});

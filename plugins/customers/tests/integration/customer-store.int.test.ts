import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CustomerEntity } from '../../infrastructure/customer.entity';
import { PgCustomerStore } from '../../infrastructure/pg-customer-store';
import { TenantCustomerTransactions } from '../../infrastructure/tenancy-customer-ports';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
/** One snowflake worker id per customers integration file. */
const SNOWFLAKE_WORKER_ID = 971;
const BOOT_TIMEOUT_MS = 120_000;
const PHONE = '+213661000301';
const AT = new Date('2026-12-01T10:00:00Z');

/** The store and its transactions alone, without the projection's order-intake and spam chain. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: [CustomerEntity],
  providers: [PgCustomerStore, TenantCustomerTransactions],
})
// A Vendure plugin is a decorated class; this one only registers the table and its adapters.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
class CustomerStoreTestPlugin {}

const { server } = createPluginTestEnvironment({
  plugins: [
    // Tenancy keys its limiter by `req.ip`: these tests send no client address header.
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({
      redisUrl: TEST_REDIS_URL,
      platformDomain: 'localhost',
      snowflakeWorkerId: SNOWFLAKE_WORKER_ID,
    }),
    CustomerStoreTestPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});

const COUNTERS = {
  ordersCount: 2,
  inProgressCount: 1,
  deliveredCount: 1,
  returnedCount: 0,
  canceledCount: 0,
  spent: 4000,
  firstOrderAt: AT,
  lastOrderAt: AT,
  lastReturnedAt: null,
  storeIds: ['9401', '9402'],
  name: 'Amina',
  wilayaCode: '16',
  communeOns: 1601,
};

/** The row lock of the projection (D4700) on a real Postgres. */
describe('customer store', () => {
  let a: RequestTenantScope;
  let b: RequestTenantScope;
  const store = () => server.app.get(PgCustomerStore);
  const transactions = () => server.app.get(TenantCustomerTransactions);
  const customers = () => server.app.get(TenantRepositoryFactory).for(CustomerEntity);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    a = new RequestTenantScope(ctx, toBusinessId('9311'));
    b = new RequestTenantScope(ctx, toBusinessId('9312'));
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('makes one row of a phone that two transactions lock at once, and one per business', async () => {
    // Act
    await Promise.all([
      transactions().run(a, (tx) => store().lock(tx, PHONE)),
      transactions().run(a, (tx) => store().lock(tx, PHONE)),
      transactions().run(b, (tx) => store().lock(tx, PHONE)),
    ]);

    // Assert
    expect(await customers().count(a, { phoneE164: PHONE })).toBe(1);
    expect(await customers().count(b, { phoneE164: PHONE })).toBe(1);
  });

  it('writes the order columns without touching the note or the ban', async () => {
    // Arrange
    await customers().update(a, { phoneE164: PHONE }, { internalNote: 'calls after 18:00', isBanned: true });

    // Act
    await transactions().run(a, async (tx) => {
      await store().lock(tx, PHONE);
      await store().writeCounters(tx, PHONE, COUNTERS);
    });

    // Assert
    expect(await customers().findOne(a, { phoneE164: PHONE })).toMatchObject({
      ...COUNTERS,
      internalNote: 'calls after 18:00',
      isBanned: true,
    });
    expect(await customers().findOne(b, { phoneE164: PHONE })).toMatchObject({ ordersCount: 0, name: null });
  });

  it('writes the ban columns without touching the counts', async () => {
    // Act
    await transactions().run(a, async (tx) => {
      await store().lock(tx, PHONE);
      await store().writeStanding(tx, PHONE, { isBanned: true, banReason: 'abusive', bannedAt: AT });
    });

    // Assert
    expect(await customers().findOne(a, { phoneE164: PHONE })).toMatchObject({
      isBanned: true,
      banReason: 'abusive',
      bannedAt: AT,
      ordersCount: 2,
    });
  });

  it("lists the business's rows untouched since a time, and strips the contact of an idle one only", async () => {
    // Arrange
    const idle = '+213661000302';
    const since = new Date();
    await transactions().run(a, (tx) => store().lock(tx, idle));
    await customers().update(a, { phoneE164: idle }, { name: 'Sara', wilayaCode: '31', updatedAt: AT });
    await customers().update(a, { phoneE164: PHONE }, { updatedAt: AT });
    await transactions().run(b, (tx) => store().lock(tx, idle));

    // Act
    const untouched = await store().untouchedSince(a, since, null, 10);
    const afterFirst = await store().untouchedSince(a, since, PHONE, 10);
    await store().clearIdleContact(a, idle);
    await store().clearIdleContact(a, PHONE);

    // Assert
    expect(untouched).toEqual([PHONE, idle]);
    expect(afterFirst).toEqual([idle]);
    expect(await customers().findOne(a, { phoneE164: idle })).toMatchObject({ name: null, wilayaCode: null });
    expect(await customers().findOne(a, { phoneE164: PHONE })).toMatchObject({ name: 'Amina', isBanned: true });
  });
});

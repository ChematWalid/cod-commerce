import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { PluginCommonModule, RequestContextService, VendurePlugin } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CustomerEntity } from '../../infrastructure/customer.entity';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
/** One snowflake worker id per customers integration file. */
const SNOWFLAKE_WORKER_ID = 970;
const BOOT_TIMEOUT_MS = 120_000;
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const PHONE = '+213555123456';
const AT = new Date('2026-12-01T10:00:00Z');

/**
 * The customer table alone: `CustomersPlugin` imports order-intake and spam for its projection, whose chain these
 * table tests do not need; `entities.test.ts` checks the plugin registers exactly this table.
 */
@VendurePlugin({ imports: [PluginCommonModule], entities: [CustomerEntity] })
// A Vendure plugin is a decorated class; this one only registers the table.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
class CustomerTableTestPlugin {}

const { server } = createPluginTestEnvironment({
  plugins: [
    // Tenancy keys its limiter by `req.ip`: these tests send no client address header.
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({
      redisUrl: TEST_REDIS_URL,
      platformDomain: 'localhost',
      snowflakeWorkerId: SNOWFLAKE_WORKER_ID,
    }),
    CustomerTableTestPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});

const codeOf = (attempt: Promise<unknown>): Promise<unknown> =>
  attempt.then(
    () => undefined,
    (error: unknown) => (error as { driverError?: { code?: unknown } }).driverError?.code,
  );

/** The `cod_customer` table through `TenantRepository` (ADR 0002): the same phone is two customers in two businesses. */
describe('customer table', () => {
  let a: RequestTenantScope;
  let b: RequestTenantScope;
  const customers = () => server.app.get(TenantRepositoryFactory).for(CustomerEntity);
  const row = (id: string) => ({ id, phoneE164: PHONE, createdAt: AT, updatedAt: AT });

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    a = new RequestTenantScope(ctx, toBusinessId('9301'));
    b = new RequestTenantScope(ctx, toBusinessId('9302'));
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('keeps the same phone as one customer per business, each unseen by the other', async () => {
    // Arrange
    await customers().insert(a, row('1'));
    await customers().insert(b, row('2'));

    // Act
    const duplicate = await codeOf(customers().insert(a, row('3')));
    const seenByB = await customers().find(b);

    // Assert
    expect(duplicate).toBe(UNIQUE_VIOLATION);
    expect(seenByB.map((customer) => customer.id)).toEqual(['2']);
  });

  it('starts a customer with no orders, no note and no ban', async () => {
    // Act
    const stored = await customers().findOne(a, { id: '1' });

    // Assert
    expect(stored).toMatchObject({
      ordersCount: 0,
      spent: 0,
      storeIds: [],
      internalNote: '',
      isBanned: false,
      banReason: null,
      name: null,
    });
  });

  it('refuses a customer tied to a store', async () => {
    // Act
    const code = await codeOf(customers().insert(a, { ...row('4'), phoneE164: '+213555123457', storeId: '9401' }));

    // Assert
    expect(code).toBe(CHECK_VIOLATION);
  });
});

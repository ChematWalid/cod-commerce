import { randomInt } from 'node:crypto';
import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { PartitionedTableSchema } from '@cod/shared';
import {
  type BusinessFixture,
  createStoreTestEnvironment,
  createTwoBusinesses,
  PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN,
  PLUGIN_TEST_INITIAL_DATA,
  StoreKit,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import type { Provider, Type } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin, type VendureConfig } from '@vendure/core';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { CustomerCallers } from '../../api/customer-callers';
import { CUSTOMER_CALLERS } from '../../application/ports/customer-callers.port';
import { CustomersController } from '../../api/customers.controller';
import { CustomerProjection } from '../../application/customer-projection.service';
import {
  BUYER_BANS,
  BUYER_ORDERS,
  type BuyerBanPort,
  type BuyerOrdersPort,
  CUSTOMER_STORE,
  CUSTOMER_TRANSACTIONS,
  type CustomerStore,
  type CustomerTransactions,
} from '../../application/ports/customer-projection.port';
import { ORDER_CANCELS } from '../../application/ports/customers-api.port';
import { CUSTOMERS_SIGNALS } from '../../application/ports/customers-signals.port';
import { CustomerEntity } from '../../infrastructure/customer.entity';
import { CUSTOMERS_API_PROVIDERS } from '../../infrastructure/customers-api.providers';
import { customersSignals } from '../../infrastructure/customers-signals';
import { PgCustomerStore } from '../../infrastructure/pg-customer-store';
import { TenantCustomerTransactions } from '../../infrastructure/tenancy-customer-ports';
import { buyerBansFake, cancellerFake } from '../fakes/buyer-bans';
import { buyerOrdersFake } from '../fakes/buyer-orders';

/** The real projection over the real row store, with the file's reader and ban facade: a block refreshes the row. */
const PROJECTION: Provider = {
  provide: CustomerProjection,
  useFactory: (
    orders: BuyerOrdersPort,
    bans: BuyerBanPort,
    customers: CustomerStore,
    transactions: CustomerTransactions,
  ) =>
    new CustomerProjection({
      orders,
      bans,
      customers,
      transactions,
      businesses: { after: () => Promise.resolve([]) },
      cursor: { get: () => Promise.resolve(undefined), set: () => Promise.resolve() },
      signals: customersSignals,
      now: Date.now,
      onRebuildFailure: () => undefined,
    }),
  inject: [BUYER_ORDERS, BUYER_BANS, CUSTOMER_STORE, CUSTOMER_TRANSACTIONS],
};

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const BOOT_TIMEOUT_MS = 180_000;

/** What a suite takes from rbac (only a test file imports its entry) and the fakes standing in for other lanes. */
export interface CustomersApiModules {
  readonly plugins: NonNullable<VendureConfig['plugins']>;
  readonly partitionedSchemas: readonly PartitionedTableSchema[];
  /** Providers that replace the other lanes' ports (order-intake's reader, spam's facade, order-ops' canceller). */
  readonly fakes?: Provider[];
  /** Controllers beside the customers' own, e.g. a probe over a provider no route reaches. */
  readonly controllers?: Type[];
}

/** A customer row to plant: its business, the stores it ordered in, and any column to set. */
export interface PlantedCustomer {
  readonly business: BusinessFixture;
  readonly stores: readonly StoreFixture[];
  readonly phone: string;
  readonly columns?: Record<string, string | number | boolean | null>;
}

/** The customers kit: the generic store kit plus planting `cod_customer` rows (test-only SQL). */
export class CustomersKit extends StoreKit {
  /** Plants a customer; its id. */
  async plant(customer: PlantedCustomer): Promise<string> {
    const id = String(randomInt(1, 2 ** 47));
    const columns = { name: 'Amina', wilayaCode: '16', communeOns: 1601, ordersCount: 1, ...customer.columns };
    const names = Object.keys(columns);
    const values = Object.values(columns);
    const placeholders = names.map((_, index) => `$${String(index + 5)}`);
    await this.query(
      `INSERT INTO cod_customer (id, "businessId", "phoneE164", "storeIds", "createdAt", "updatedAt", ${names
        .map((name) => `"${name}"`)
        .join(', ')}) VALUES ($1, $2, $3, $4, now(), now(), ${placeholders.join(', ')})`,
      [id, customer.business.businessId, customer.phone, customer.stores.map((store) => store.id), ...values],
    );
    return id;
  }

  /** The business's activity rows of `action`, newest first. */
  activityOf(business: BusinessFixture, action: string): Promise<{ diff: Record<string, unknown> }[]> {
    return this.query('SELECT diff FROM activity_log WHERE "businessId" = $1 AND action = $2 ORDER BY id DESC', [
      business.businessId,
      action,
    ]);
  }
}

/** What a suite shares once its server booted: the kit and businesses A and B with two stores each. */
export interface CustomersSuite {
  kit: CustomersKit;
  fixtures: TwoBusinesses;
}

/**
 * Boots a test server with the customers REST API alone, over the real guard, rbac roles, tenancy and `cod_customer`;
 * the other lanes' ports are the file's fakes. One snowflake worker id per file.
 */
export function customersSuite(workerId: number, modules: CustomersApiModules): CustomersSuite {
  @VendurePlugin({
    imports: [PluginCommonModule, TenancyPlugin, RateLimitPlugin],
    entities: [CustomerEntity],
    providers: [
      ...CUSTOMERS_API_PROVIDERS,
      CustomerCallers,
      { provide: CUSTOMER_CALLERS, useExisting: CustomerCallers },
      { provide: CUSTOMER_TRANSACTIONS, useClass: TenantCustomerTransactions },
      { provide: CUSTOMER_STORE, useClass: PgCustomerStore },
      { provide: CUSTOMERS_SIGNALS, useValue: customersSignals },
      PROJECTION,
      // A file's own fakes come after the defaults and win.
      { provide: BUYER_ORDERS, useValue: buyerOrdersFake([]) },
      { provide: BUYER_BANS, useValue: buyerBansFake() },
      { provide: ORDER_CANCELS, useValue: cancellerFake() },
      ...(modules.fakes ?? []),
    ],
    controllers: [CustomersController, ...(modules.controllers ?? [])],
  })
  // A Vendure plugin is a decorated class; this one only wires the API under test.
  // eslint-disable-next-line @typescript-eslint/no-extraneous-class
  class CustomersApiTestPlugin {}

  const { server, adminClient } = createStoreTestEnvironment({
    plugins: [
      PlatformPartitionsPlugin,
      RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
      TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId: workerId }),
      ...modules.plugins,
      CustomersApiTestPlugin,
    ],
    partitionedSchemas: modules.partitionedSchemas,
    partitionMaintenance: PartitionMaintenanceService,
  });
  const suite = {} as CustomersSuite;
  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    suite.kit = new CustomersKit(server.app, adminClient);
    suite.fixtures = await createTwoBusinesses(adminClient);
  }, BOOT_TIMEOUT_MS);
  afterEach(async () => {
    adminClient.setChannelToken(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await adminClient.asSuperAdmin();
  });
  afterAll(async () => {
    await server.destroy();
  });
  return suite;
}

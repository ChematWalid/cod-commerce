import { CatalogPlugin } from '@cod/plugin-catalog';
import { OffersPlugin } from '@cod/plugin-offers';
import { PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { PlatformJobsPlugin } from '@cod/plugin-platform-jobs';
import { OUTBOX_SCHEMAS, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { parseQuoteKeys, quoteKeyRing, type QuoteKeyRing } from '@cod/shared/quote-keys';
import { createPluginTestEnvironment, loadPluginTestDbConfig, withPartitionedSchemas } from '@cod/testing';
import type { PartitionedTableSchema } from '@cod/shared';
import type { VendureConfig } from '@vendure/core';
import { VISITOR_EVENT_SCHEMA } from '../../infrastructure/visitor-event-schema';
import { OrderIntakePlugin } from '../../order-intake.plugin';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';

/**
 * The quote keys of the offers the intake prices with, read from `QUOTE_HMAC_*` like the server does (copy of the
 * delivery-pricing kit): CI sets them, a local run takes them from `apps/server/.env`. No key is made up here.
 */
export function quoteKeysFromEnv(): QuoteKeyRing {
  const keys = process.env['QUOTE_HMAC_KEYS'];
  const activeKid = process.env['QUOTE_HMAC_ACTIVE_KID'];
  if (keys === undefined || activeKid === undefined) {
    throw new Error('the order-intake tests need QUOTE_HMAC_KEYS and QUOTE_HMAC_ACTIVE_KID (see .env.example)');
  }
  return quoteKeyRing(parseQuoteKeys(keys), activeKid);
}

/** Plugins a file adds beyond the intake chain (rbac and its partitioned activity log, D3419), passed per file. */
export interface OrderIntakeForeignModules {
  readonly plugins: NonNullable<VendureConfig['plugins']>;
  /** Plugins registered after the intake, so their configuration runs after its (order-ops' process, D3406). */
  readonly after?: NonNullable<VendureConfig['plugins']>;
  readonly partitionedSchemas: readonly PartitionedTableSchema[];
  /** The header a test names its client address with; empty (the default) means the socket's address. */
  readonly clientIpHeader?: string;
}

const NO_FOREIGN_MODULES: OrderIntakeForeignModules = { plugins: [], partitionedSchemas: [] };

/**
 * A Vendure test server with the order intake and the modules it imports, configured the way the server does:
 * tenancy scopes the read-model tables, the offers take the buyer history the intake registers (D3416), and the
 * catalog they import writes to the partitioned outbox. One snowflake worker id per test file.
 */
export function orderIntakeTestEnvironment(
  snowflakeWorkerId: number,
  appEnv: string,
  foreign: OrderIntakeForeignModules = NO_FOREIGN_MODULES,
): ReturnType<typeof createPluginTestEnvironment> {
  const environment = createPluginTestEnvironment({
    plugins: [
      PlatformPartitionsPlugin,
      RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: foreign.clientIpHeader ?? '' }),
      TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId }),
      PlatformJobsPlugin.init({ redisUrl: TEST_REDIS_URL, appEnv }),
      PlatformFlagsPlugin.init({ redisUrl: TEST_REDIS_URL, appEnv }),
      PlatformOutboxPlugin,
      ...foreign.plugins,
      CatalogPlugin,
      OffersPlugin.init({ quoteKeys: quoteKeysFromEnv() }),
      OrderIntakePlugin.init({ redisUrl: TEST_REDIS_URL, appEnv }),
      ...(foreign.after ?? []),
    ],
    db: loadPluginTestDbConfig(process.env),
  });
  withPartitionedSchemas(
    environment.server,
    [...OUTBOX_SCHEMAS, VISITOR_EVENT_SCHEMA, ...foreign.partitionedSchemas],
    PartitionMaintenanceService,
  );
  return environment;
}

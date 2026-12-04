import { PartitionMaintenanceService, PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, withPartitionedSchemas } from '@cod/testing';
import { ORDER_EVENT_SCHEMA } from '../../infrastructure/order-event-schema';
import { OrderOpsPlugin } from '../../order-ops.plugin';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';

/** Two businesses' scopes, outside any request: the stores read and write through the raw connection. */
export const BUSINESS_A: TenantScope = { businessId: toBusinessId('7101') };
export const BUSINESS_B: TenantScope = { businessId: toBusinessId('7102') };

/** A Postgres error's SQLSTATE, or undefined when `attempt` succeeds. */
export const sqlStateOf = (attempt: Promise<unknown>): Promise<unknown> =>
  attempt.then(
    () => undefined,
    (error: unknown) => (error as { code?: unknown }).code,
  );

/**
 * A Vendure test server with order-ops and the modules it imports: tenancy (and the rate limiter it registers beside),
 * and the partition registry that creates the current `order_event` partitions. One snowflake worker id per file.
 */
export function orderOpsTestEnvironment(snowflakeWorkerId: number): ReturnType<typeof createPluginTestEnvironment> {
  const environment = createPluginTestEnvironment({
    plugins: [
      PlatformPartitionsPlugin,
      RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
      TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId }),
      OrderOpsPlugin,
    ],
    db: loadPluginTestDbConfig(process.env),
  });
  withPartitionedSchemas(environment.server, [ORDER_EVENT_SCHEMA], PartitionMaintenanceService);
  return environment;
}

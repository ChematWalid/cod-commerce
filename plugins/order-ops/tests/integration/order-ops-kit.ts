import { CatalogImportPlugin } from '@cod/plugin-catalog-import';
import { DeliveryPricingPlugin } from '@cod/plugin-delivery-pricing';
import { GeoPlugin } from '@cod/plugin-geo';
import { type TenantScope, toBusinessId } from '@cod/shared';
import type { createPluginTestEnvironment } from '@cod/testing';
import { orderIntakeTestEnvironment } from '../../../order-intake/tests/integration/order-intake-test-plugins';
import { ORDER_EVENT_SCHEMA } from '../../infrastructure/order-event-schema';
import { OrderOpsPlugin } from '../../order-ops.plugin';

/** Two businesses' scopes, outside any request: the stores read and write through the raw connection. */
export const BUSINESS_A: TenantScope = { businessId: toBusinessId('7101') };
export const BUSINESS_B: TenantScope = { businessId: toBusinessId('7102') };

/** A Postgres error's SQLSTATE, or undefined when `attempt` succeeds. */
export const sqlStateOf = (attempt: Promise<unknown>): Promise<unknown> =>
  attempt.then(
    () => undefined,
    (error: unknown) => (error as { code?: unknown }).code,
  );

/** Catalog-import with objects in memory: order-ops writes its exports to its private bucket (D4208). */
export const CATALOG_IMPORT_TEST_PLUGIN = CatalogImportPlugin.init({
  objectStorage: { kind: 'memory' },
  linkScraper: 'fixture',
  appEnv: 'test',
});

/**
 * Order-ops and the modules it imports beyond intake's chain: catalog-import's bucket and writers, and geo's town
 * directory the export names communes from (the intake HTTP suite already boots geo), and delivery-pricing, whose
 * entities Vendure registers only from the top-level plugin list (the business-creation hook writes a fee group).
 */
export const ORDER_OPS_TEST_PLUGINS = [CATALOG_IMPORT_TEST_PLUGIN, GeoPlugin, DeliveryPricingPlugin, OrderOpsPlugin];

/**
 * A Vendure test server with order-ops after the order intake chain it imports (intake, the outbox, tenancy and the
 * partition registry that creates the current `order_event` partitions), registered after intake so its process is
 * appended to intake's (D3406). One snowflake worker id per file.
 */
export function orderOpsTestEnvironment(snowflakeWorkerId: number): ReturnType<typeof createPluginTestEnvironment> {
  return orderIntakeTestEnvironment(snowflakeWorkerId, `test-order-ops-${String(snowflakeWorkerId)}`, {
    plugins: [],
    after: ORDER_OPS_TEST_PLUGINS,
    partitionedSchemas: [ORDER_EVENT_SCHEMA],
  });
}

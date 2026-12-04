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

/**
 * A Vendure test server with order-ops after the order intake chain it imports (intake, the outbox, tenancy and the
 * partition registry that creates the current `order_event` partitions), registered after intake so its process is
 * appended to intake's (D3406). One snowflake worker id per file.
 */
export function orderOpsTestEnvironment(snowflakeWorkerId: number): ReturnType<typeof createPluginTestEnvironment> {
  return orderIntakeTestEnvironment(snowflakeWorkerId, `test-order-ops-${String(snowflakeWorkerId)}`, {
    plugins: [],
    after: [OrderOpsPlugin],
    partitionedSchemas: [ORDER_EVENT_SCHEMA],
  });
}

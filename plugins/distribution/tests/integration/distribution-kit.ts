import { AuthPlugin } from '@cod/plugin-auth';
import { ORDER_EVENT_SCHEMA } from '@cod/plugin-order-ops';
import type { OutboxDelivery } from '@cod/plugin-platform-outbox';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TeamPlugin } from '@cod/plugin-team';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type AssignmentMode, DISTRIBUTION_DEFAULTS, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, createPluginTestEnvironment, StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import type { SimpleGraphQLClient } from '@vendure/testing';
import { TransactionalConnection } from '@vendure/core';
import { projectionKit } from '../../../order-intake/tests/integration/cod-order-projection-kit';
import { orderIntakeTestEnvironment } from '../../../order-intake/tests/integration/order-intake-test-plugins';
import { ORDER_OPS_TEST_PLUGINS } from '../../../order-ops/tests/integration/order-ops-kit';
import { signInFromFreshAddresses, TEST_CLIENT_IP_HEADER } from '../../../team/tests/integration/fresh-sign-in-address';
import { authTestOptions, TEST_DASHBOARD_URL, TeamKit } from '../../../team/tests/integration/team-kit';
import { DistributionPlugin } from '../../distribution.plugin';
import { AssignmentSettingsRepository } from '../../infrastructure/assignment-settings.repository';
import { ASSIGN_CONSUMER_NAME, OrderPlacedConsumer } from '../../infrastructure/order-placed.consumer';

/**
 * The server's whole chain for distribution: rbac and auth (team's imports), the intake chain, order-ops with its
 * timeline, team and the plugin. One snowflake worker id per file.
 */
export function distributionTestEnvironment(snowflakeWorkerId: number): ReturnType<typeof createPluginTestEnvironment> {
  const environment = orderIntakeTestEnvironment(snowflakeWorkerId, `test-distribution-${String(snowflakeWorkerId)}`, {
    plugins: [RbacPlugin, AuthPlugin.init(authTestOptions())],
    after: [...ORDER_OPS_TEST_PLUGINS, TeamPlugin.init({ dashboardUrl: TEST_DASHBOARD_URL }), DistributionPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA, ORDER_EVENT_SCHEMA],
    clientIpHeader: TEST_CLIENT_IP_HEADER,
  });
  // The files share one Valkey and auth's per-address login limit: sign in from a fresh address each time (as Team's tests).
  signInFromFreshAddresses(environment.adminClient);
  return environment;
}

/** A team member as the tests hand orders to them. */
export interface TestMember {
  readonly administratorId: string;
  readonly memberId: string;
}

/** A valid `order.placed` payload for `store`; the consumer reads the order itself, never these values. */
const placedPayload = (store: StoreFixture) => ({
  orderId: '1',
  orderNumber: '#00000001',
  storeId: store.id,
  total: 9100,
  itemCount: 2,
  channel: 'storefront',
  quoteHash: null,
});

/** Members, orders, settings and deliveries for the distribution integration tests. */
export function distributionKit(app: INestApplication, client: SimpleGraphQLClient, firstOrderId: number) {
  const orders = projectionKit(app, firstOrderId);
  const team = new TeamKit(app, client);
  let outboxId = firstOrderId;

  /** A new member of `business` whose one role holds `grants` on `stores` (every store when omitted). */
  const member = async (
    business: BusinessFixture,
    grants: readonly PermissionKey[],
    stores?: readonly StoreFixture[],
  ): Promise<TestMember> => {
    const created = await team.teamMemberWith(business, await team.customRole(business, grants), stores);
    return { administratorId: String(created.administratorId), memberId: created.memberId };
  };

  /** Only `receiving` take orders in `business` (its owner and earlier members stop), and no order counts as load. */
  const onlyReceiving = async (business: BusinessFixture, receiving: readonly TestMember[]): Promise<void> => {
    const ids = receiving.map(({ administratorId }) => Number(administratorId));
    await orders.sql(
      `UPDATE team_member SET "receivingOrders" = ("administratorId" = ANY($2::int[])), "maxOpenOrders" = NULL
       WHERE "businessId" = $1`,
      [business.businessId, ids],
    );
    await orders.sql(`UPDATE cod_order SET "assigneeId" = NULL WHERE "businessId" = $1`, [business.businessId]);
  };

  const setLimit = (target: TestMember, limit: number): Promise<unknown> =>
    orders.sql(`UPDATE team_member SET "maxOpenOrders" = $2 WHERE "id" = $1`, [target.memberId, limit]);

  /** `count` open orders of `store` already held by `holder`. */
  const holding = async (business: BusinessFixture, holder: TestMember, count: number): Promise<void> => {
    for (let index = 0; index < count; index += 1) {
      const { id } = await orders.seedOrder(business, business.stores[0]);
      await orders.sql(`UPDATE cod_order SET "assigneeId" = $2, "assignedAt" = now() WHERE "id" = $1`, [
        id,
        holder.administratorId,
      ]);
    }
  };

  /** Saves `mode` for `business` with a fresh in-turn pointer. */
  const useMode = async (business: BusinessFixture, mode: AssignmentMode): Promise<void> => {
    const scope = await orders.scopeOf(business);
    await app.get(AssignmentSettingsRepository).save(scope, { ...DISTRIBUTION_DEFAULTS, mode });
    await app.get(AssignmentSettingsRepository).savePointer(scope, null);
  };

  /** One `order.placed` delivery of `codOrderId`, as the outbox runs it: in a transaction, with its scope. */
  const deliver = async (business: BusinessFixture, codOrderId: string, payload: unknown = null): Promise<void> => {
    outboxId += 1;
    const delivery: OutboxDelivery = {
      outboxId: String(outboxId),
      createdAt: new Date().toISOString(),
      businessId: business.businessId,
      storeId: business.stores[0].id,
      topic: 'order.placed',
      aggregateId: codOrderId,
      payload: (payload ?? placedPayload(business.stores[0])) as OutboxDelivery['payload'],
      consumer: ASSIGN_CONSUMER_NAME,
      idempotencyKey: `${String(outboxId)}:${ASSIGN_CONSUMER_NAME}`,
      attempt: 1,
    };
    const scope = await orders.scopeOf(business);
    await app
      .get(TransactionalConnection)
      .withTransaction(scope.ctx, (ctx) =>
        app.get(OrderPlacedConsumer).handle(delivery, new RequestTenantScope(ctx, scope.businessId)),
      );
  };

  /** The order's assignee and its `assignment` timeline payloads, oldest first. */
  const assignmentOf = async (codOrderId: string) => {
    const row = await orders.rowOf(codOrderId);
    const events = await orders.sql<{ payload: Record<string, unknown>; actorKind: string }>(
      `SELECT payload, "actorKind" FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment' ORDER BY id`,
      [codOrderId],
    );
    return { assigneeId: row['assigneeId'] as string | null, events };
  };

  return { ...orders, member, onlyReceiving, setLimit, holding, useMode, deliver, assignmentOf };
}

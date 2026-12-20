import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { randomUUID } from 'node:crypto';
import { ConfigService, RequestContextService, TransactionalConnection, User } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { CreatorAssignment } from '../../infrastructure/creator-assignment.adapter';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';

const suite = orderActionsSuite(972, 'test-creator-assignment', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

/** Runs the creator hook for `codOrderId` as a superadmin on `store`'s channel, in a transaction as a create does. */
async function assignAsSuperadmin(business: BusinessFixture, store: StoreFixture, codOrderId: string): Promise<void> {
  const connection = suite.app.get(TransactionalConnection);
  const { identifier } = suite.app.get(ConfigService).authOptions.superadminCredentials;
  const user = await connection.rawConnection
    .getRepository(User)
    .findOneOrFail({ where: { identifier }, relations: { roles: { channels: true } } });
  const ctx = await suite.app
    .get(RequestContextService)
    .create({ apiType: 'admin', channelOrToken: store.channelToken, user });
  await connection.withTransaction(ctx, (transactional) =>
    suite.app
      .get(CreatorAssignment, { strict: false })
      .assignCreator(new RequestTenantScope(transactional, toBusinessId(business.businessId)), {
        codOrderId,
        storeId: store.id,
      }),
  );
}

/** D4412: only a member of the business is handed the order they create; a platform superadmin never is. */
describe('creator assignment of a dashboard order', () => {
  const a = (): BusinessFixture => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];

  it('refuses a superadmin a dashboard create, having no business to create in (403)', async () => {
    // Arrange
    await kit.http().client.asSuperAdmin();
    kit.http().client.setChannelToken(store().channelToken);
    const body = {
      storeId: store().id,
      orderClient: { name: 'Amina Buyer', phone: '+213555123456', wilayaCode: '16', communeOns: '1601' },
      orderItems: [{ variantId: kit.variantOf(store()), quantity: 1 }],
      expectedTotal: 1,
    };

    // Act
    const answer = await kit.http().rest('POST', '/orders', body, keyed(randomUUID()));

    // Assert
    expect(answer.status).toBe(403);
  });

  it('hands a superadmin nothing: the order stays never assigned, with no creator row', async () => {
    // Arrange
    const { codOrderId } = await kit.place(store());

    // Act
    await assignAsSuperadmin(a(), store(), codOrderId);

    // Assert
    expect(await kit.rowOf(codOrderId)).toMatchObject({ assigneeId: null, assignedAt: null });
    const rows = await kit
      .http()
      .sql(`SELECT 1 FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment'`, [codOrderId]);
    expect(rows).toEqual([]);
  });
});

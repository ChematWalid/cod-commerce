import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { BAN_CAPABILITY_REGISTRAR } from '../../infrastructure/detail/ban-capability.registry';
import type { BanCapabilityRegistrar } from '../../domain/ports/order-detail.port';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(975, 'test-order-detail-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);

const VIEW_ALL = ['orders.view', 'orders.view-all'] as const;
const DETAIL_DOCUMENT = `query ($id: String!) { codOrderDetail(id: $id) {
  id status allowedActions editable editReach capabilities { ban } standing { isBanned banReason customerId }
  totals { subtotal shipping total itemCount } buyer { phone }
} }`;

describe('order detail read model (P4.S3 Task 11, D4306, D4308)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const detailOf = (codOrderId: string) => kit.http().rest('GET', `/orders/${codOrderId}/detail`);

  it('answers the page shell of a placed order: header, lines, money, buyer, actions, capabilities', async () => {
    // Arrange
    const order = await kit.place(store(), 2);
    const row = await kit.rowOf(order.codOrderId);
    await kit.http().asOwner(a());

    // Act
    const answer = await detailOf(order.codOrderId);

    // Assert
    const detail = fieldsOf(answer);
    expect(answer.status).toBe(200);
    expect(detail).toMatchObject({
      id: order.codOrderId,
      status: 'pending',
      pills: { delivery: 'not_shipped', payment: 'pending' },
      assigneeId: null,
      source: { channel: 'storefront' },
      customFields: { values: {}, missingFields: [] },
      discounts: [],
      editable: true,
      standing: null,
      capabilities: { ban: false },
    });
    expect(detail['items']).toMatchObject([{ name: expect.stringContaining('Kaftan') as string, quantity: 2 }]);
    const totals = detail['totals'] as Record<string, number>;
    expect(totals).toMatchObject({ total: row['total'], itemCount: 2 });
    expect((totals['subtotal'] ?? 0) - (row['discountTotal'] as number) + (totals['shipping'] ?? 0)).toBe(
      totals['total'],
    );
    expect(detail['buyer']).toMatchObject({
      phone: '+213555123456',
      communeOns: '1601',
      communeName: { name: expect.any(String) as string, arabicName: expect.any(String) as string },
    });
    expect(detail['allowedActions']).toEqual(
      expect.arrayContaining(['confirm', 'cancel', 'schedule', 'mark_spam', 'duplicate', 'edit', 'discount']),
    );
    expect(detail['allowedActions']).not.toContain('restore');
  });

  it('lists the manual discount with its note and names its actor and the comment author', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    const expectedTotal = Number((await kit.rowOf(order.codOrderId))['total']);
    const discount = await kit
      .http()
      .rest('POST', `/orders/${order.codOrderId}/discounts`, { amount: 100, note: 'Late', expectedTotal });
    const comment = await kit.http().rest('POST', `/orders/${order.codOrderId}/comments`, { body: 'Called buyer' });

    // Act
    const detail = fieldsOf(await detailOf(order.codOrderId));

    // Assert
    const ownerId = String(fieldsOf(comment)['authorId']);
    expect(detail['discounts']).toMatchObject([{ kind: 'manual', amount: 100, note: 'Late', actorId: ownerId }]);
    expect(detail['people']).toEqual([{ id: ownerId, name: expect.any(String) as string }]);
    expect(fieldsOf(discount)['discount']).toMatchObject({ actorId: ownerId });
  });

  it('lists only the actions the caller holds on the store, filtered by the order state', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asMember(a(), [...VIEW_ALL, 'orders.confirm']);

    // Act
    const detail = fieldsOf(await detailOf(order.codOrderId));

    // Assert
    expect(detail['allowedActions']).toEqual(['confirm']);
  });

  it('lists the restore of a cancelled order and nothing that needs the order to be live', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().sql(`UPDATE cod_order SET status = 'Cancelled' WHERE id = $1`, [order.codOrderId]);
    await kit.http().asOwner(a());

    // Act
    const detail = fieldsOf(await detailOf(order.codOrderId));

    // Assert
    expect(detail['status']).toBe('canceled');
    expect(detail['allowedActions']).toEqual(expect.arrayContaining(['restore', 'duplicate', 'set_custom_status']));
    expect(detail['allowedActions']).not.toEqual(expect.arrayContaining(['confirm', 'cancel', 'discount']));
    expect(detail).toMatchObject({ editable: false, editReach: 'note-only' });
  });

  it('lists the required custom fields the order leaves empty', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());
    await kit.http().rest('PUT', '/orders/custom-field-definitions', {
      fields: [
        { key: 'gift_note', label: { ar: 'ملاحظة', en: 'Gift note' }, kind: 'text', required: true, active: true },
      ],
    });

    // Act
    const detail = fieldsOf(await detailOf(order.codOrderId));

    // Assert
    expect(detail['customFields']).toEqual({ values: {}, missingFields: ['gift_note'] });
  });

  it('answers on the Admin API as on REST', async () => {
    // Arrange
    const order = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const answer = await kit.gql(DETAIL_DOCUMENT, { id: order.codOrderId });

    // Assert
    expect(answer.code).toBeUndefined();
    expect(answer.data?.['codOrderDetail']).toMatchObject({
      id: order.codOrderId,
      status: 'pending',
      standing: null,
      capabilities: { ban: false },
      buyer: { phone: '+213555123456' },
    });
  });

  it("answers 403 without orders.view and 404 for another business's order, on both surfaces", async () => {
    // Arrange
    const order = await kit.place(store());

    // Act
    await kit.http().asMember(a(), ['orders.edit']);
    const denied = await detailOf(order.codOrderId);
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await detailOf(order.codOrderId);
    const foreignGql = await kit.gql(DETAIL_DOCUMENT, { id: order.codOrderId });

    // Assert
    expect(denied.status).toBe(403);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(foreignGql.code).toBe(C.ORDER_NOT_FOUND);
    expect(JSON.stringify(foreign.body)).not.toContain('555123456');
  });

  it("shows each business's own standing of one phone on its list and page, and refuses a second capability", async () => {
    // Arrange
    const inA = await kit.place(store());
    const inB = await kit.place(suite.fixtures.b.stores[0]);
    const asked: string[] = [];
    // The same phone is banned in business A only; B may block it (the plugin decides, order-ops maps what it says).
    const registrar = suite.app.get<BanCapabilityRegistrar>(BAN_CAPABILITY_REGISTRAR);
    registrar.register({
      standingsOf: (scope, phones) => {
        asked.push(String(scope.businessId));
        const inBusinessA = String(scope.businessId) === String(a().businessId);
        return Promise.resolve(
          new Map(
            phones.map((phone) => [
              phone,
              inBusinessA
                ? { isBanned: true, banReason: 'abusive' as const, customerId: null, canBlock: false }
                : { isBanned: false, banReason: null, customerId: '7001', canBlock: true },
            ]),
          ),
        );
      },
    });
    const LIST = 'query ($query: JSON) { codOrderList(query: $query) { items { id standing { isBanned banReason } } } }';

    // Act
    await kit.http().asOwner(a());
    const pageA = fieldsOf(await detailOf(inA.codOrderId));
    const listA = await kit.http().rest('GET', '/orders');
    const listAGraphql = await kit.gql(LIST, { query: {} });
    await kit.http().asOwner(suite.fixtures.b);
    const pageB = fieldsOf(await detailOf(inB.codOrderId));
    const listB = await kit.http().rest('GET', '/orders');

    // Assert
    const standingOf = (answer: RestAnswer, id: string): unknown =>
      (fieldsOf(answer)['items'] as { id: string; standing: unknown }[]).find((row) => row.id === id)?.standing;
    expect(pageA['standing']).toEqual({ isBanned: true, banReason: 'abusive', customerId: null });
    expect(pageA['capabilities']).toEqual({ ban: false });
    expect(standingOf(listA, inA.codOrderId)).toEqual({ isBanned: true, banReason: 'abusive' });
    expect(
      (listAGraphql.data?.['codOrderList'] as { items: { id: string; standing: unknown }[] }).items.find(
        (row) => row.id === inA.codOrderId,
      )?.standing,
    ).toEqual({ isBanned: true, banReason: 'abusive' });
    expect(pageB['standing']).toEqual({ isBanned: false, banReason: null, customerId: '7001' });
    expect(pageB['capabilities']).toEqual({ ban: true });
    expect(standingOf(listB, inB.codOrderId)).toEqual({ isBanned: false, banReason: null });
    expect(JSON.stringify(listB.body)).not.toContain('abusive');
    expect(new Set(asked)).toEqual(new Set([String(a().businessId), String(suite.fixtures.b.businessId)]));
    expect(() => {
      registrar.register({ standingsOf: () => Promise.resolve(new Map()) });
    }).toThrow();
  });
});

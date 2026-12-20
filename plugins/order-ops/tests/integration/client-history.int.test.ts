import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(955, 'test-client-history', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

/** The phone every placement of the intake kit uses, in both businesses. */
const SHARED_PHONE = '0555123456';
const NEW_PHONE = '+213555000999';

const historyOf = (codOrderId: string, phone?: string) =>
  kit
    .http()
    .rest(
      'GET',
      `/orders/client-history?orderId=${codOrderId}${phone === undefined ? '' : `&phone=${encodeURIComponent(phone)}`}`,
    );

const setStatus = (codOrderId: string, status: string) =>
  kit.http().sql('UPDATE cod_order SET status = $1 WHERE id = $2', [status, codOrderId]);

describe('client history by the order phone (P4.S3 Task 8, D4305)', () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  const storeA = (): StoreFixture => a().stores[0];

  it("counts the same phone per business: A's orders to A, B's to B, across A's stores", async () => {
    // Arrange
    const [first, delivered, returned, cancelled] = [
      await kit.place(storeA()),
      await kit.place(a().stores[1]),
      await kit.place(storeA()),
      await kit.place(storeA()),
    ];
    await setStatus(delivered.codOrderId, 'Delivered');
    await setStatus(returned.codOrderId, 'Returned');
    await setStatus(cancelled.codOrderId, 'Cancelled');
    const inB = await kit.place(b().stores[0]);

    // Act
    await kit.http().asOwner(a());
    const forA = fieldsOf(await historyOf(first.codOrderId));
    await kit.http().asOwner(b());
    const forB = fieldsOf(await historyOf(inB.codOrderId));

    // Assert
    const countsOf = (h: Record<string, unknown>) => [h['delivered'], h['returned'], h['cancelled']];
    expect(Number(forA['orders'])).toBeGreaterThanOrEqual(4);
    expect(countsOf(forA)).toEqual([1, 1, 1]);
    const idsOfA = (forA['latest'] as { id: string }[]).map((order) => order.id);
    expect(idsOfA).toEqual(expect.arrayContaining([first.codOrderId, delivered.codOrderId]));
    expect(idsOfA).not.toContain(inB.codOrderId);
    expect(countsOf(forB)).toEqual([0, 0, 0]);
    expect((forB['latest'] as { id: string }[]).map((order) => order.id)).not.toContain(first.codOrderId);
    expect(JSON.stringify(forA)).not.toContain('555123456');
  });

  it("accepts the order's own phone as a check and refuses another with 403", async () => {
    // Arrange
    const order = await kit.place(storeA());
    await kit.http().asOwner(a());

    // Act
    const own = await historyOf(order.codOrderId, SHARED_PHONE);
    const probe = await historyOf(order.codOrderId, NEW_PHONE);

    // Assert
    expect(own.status).toBe(200);
    expect([probe.status, fieldsOf(probe)['code']]).toEqual([403, C.CLIENT_HISTORY_REFUSED]);
  });

  it('lists only assigned orders for an agent without orders.view-all, and 404s the rest', async () => {
    // Arrange
    const [mine, other] = [await kit.place(storeA()), await kit.place(storeA())];
    const agentId = await kit.http().asMember(a(), ['orders.view']);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, mine.codOrderId]);

    // Act
    const answer = fieldsOf(await historyOf(mine.codOrderId));
    const refused = await historyOf(other.codOrderId);

    // Assert
    expect((answer['latest'] as { id: string }[]).map((order) => order.id)).toEqual([mine.codOrderId]);
    expect(Number(answer['orders'])).toBeGreaterThan(1);
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
  });

  it("answers 403 without orders.view and 404 for another business's order, on both surfaces", async () => {
    // Arrange
    const order = await kit.place(storeA());

    // Act
    await kit.http().asMember(a(), ['orders.edit']);
    const denied = await historyOf(order.codOrderId);
    await kit.http().asOwner(b());
    const foreign = await historyOf(order.codOrderId);
    const foreignGql = await kit.gql('query ($id: String!) { codOrderClientHistory(orderId: $id) { orders } }', {
      id: order.codOrderId,
    });

    // Assert
    expect(denied.status).toBe(403);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(foreignGql.code).toBe(C.ORDER_NOT_FOUND);
  });
});

describe('contact edit (P4.S3 Task 8, D4305, D4310)', () => {
  const a = () => suite.fixtures.a;
  const storeA = (): StoreFixture => a().stores[0];
  const contact = { name: 'Amina K.', phone: NEW_PHONE, address: 'Rue 1' };
  const patch = (codOrderId: string, body: unknown = contact) =>
    kit.http().rest('PATCH', `/orders/${codOrderId}/contact`, body);

  it('changes the phone of a pending order, announces it by ids and records field names only', async () => {
    // Arrange
    const order = await kit.place(storeA());
    await kit.http().asOwner(a());

    // Act
    const answer = await patch(order.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(fieldsOf(answer)).toMatchObject({ carrierNotified: false, fields: ['customerName', 'phone', 'address'] });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ phoneE164: NEW_PHONE, address: 'Rue 1' });
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.edited', 'order.contact_edited']);
    const [payload] = await kit
      .http()
      .sql<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM outbox_event WHERE "aggregateId" = $1 AND topic = 'order.contact_edited'`,
        [order.codOrderId],
      );
    expect(Object.keys(payload?.payload ?? {}).sort()).toEqual(['codOrderId', 'orderId', 'storeId']);
    const events = await kit
      .http()
      .sql<{ payload: unknown }>(`SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'edit'`, [
        order.codOrderId,
      ]);
    expect(JSON.stringify(events)).not.toMatch(/555000999|Rue 1|Amina K/);
  });

  it('keeps the stored address when the body omits it, and clears it on an explicit null', async () => {
    // Arrange
    const order = await kit.place(storeA());
    await kit.http().asOwner(a());
    await patch(order.codOrderId);

    // Act
    const omitted = await patch(order.codOrderId, { name: 'Amina B.', phone: NEW_PHONE });
    const kept = await kit.rowOf(order.codOrderId);
    const cleared = await patch(order.codOrderId, { name: 'Amina B.', phone: NEW_PHONE, address: null });
    const afterRest = await kit.rowOf(order.codOrderId);
    await patch(order.codOrderId, { name: 'Amina B.', phone: NEW_PHONE, address: 'Rue 2' });
    const viaGraphql = await kit.gql(
      'mutation ($id: String!, $input: CodOrderContactInput!) { editCodOrderContact(id: $id, input: $input) { fields } }',
      { id: order.codOrderId, input: { name: 'Amina B.', phone: NEW_PHONE, address: null } },
    );

    // Assert
    expect([omitted.status, fieldsOf(omitted)['fields']]).toEqual([200, ['customerName']]);
    expect(kept).toMatchObject({ address: 'Rue 1' });
    expect([cleared.status, fieldsOf(cleared)['fields']]).toEqual([200, ['address']]);
    expect(afterRest).toMatchObject({ address: null });
    expect(viaGraphql.data?.['editCodOrderContact']).toEqual({ fields: ['address'] });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ address: null });
  });

  it('fixes the phone of a shipped order without re-pricing, and refuses it once delivered', async () => {
    // Arrange
    const [shipped, delivered] = [await kit.place(storeA()), await kit.place(storeA())];
    const before = await kit.rowOf(shipped.codOrderId);
    await setStatus(shipped.codOrderId, 'Shipped');
    await setStatus(delivered.codOrderId, 'Delivered');
    await kit.http().asOwner(a());

    // Act
    const fixed = await patch(shipped.codOrderId);
    const refused = await patch(delivered.codOrderId);

    // Assert
    expect([fixed.status, fieldsOf(fixed)['carrierNotified'], fieldsOf(fixed)['delta']]).toEqual([200, false, 0]);
    expect(await kit.rowOf(shipped.codOrderId)).toMatchObject({ phoneE164: NEW_PHONE, total: before['total'] });
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([409, C.ORDER_NOT_EDITABLE]);
  });

  it("answers 403 without orders.edit and 404 for another business's order, on both surfaces", async () => {
    // Arrange
    const order = await kit.place(storeA());

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);
    const denied = await patch(order.codOrderId);
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await patch(order.codOrderId);
    const foreignGql = await kit.gql(
      'mutation ($id: String!, $input: CodOrderContactInput!) { editCodOrderContact(id: $id, input: $input) { carrierNotified } }',
      { id: order.codOrderId, input: contact },
    );

    // Assert
    expect(denied.status).toBe(403);
    expect([foreign.status, fieldsOf(foreign)['code']]).toEqual([404, C.ORDER_NOT_FOUND]);
    expect(foreignGql.code).toBe(C.ORDER_NOT_FOUND);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ phoneE164: '+213555123456' });
  });
});

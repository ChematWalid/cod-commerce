import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(990, 'test-duplicate-idempotency', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};
const bodyOf = (variantId: string, quantity = 1) => ({ orderClient: CLIENT, orderItems: [{ variantId, quantity }] });
const answerOf = (answer: RestAnswer): [number, unknown] => [answer.status, fieldsOf(answer)['code']];

/** Issue 496, D4300: a dashboard duplicate places once per idempotency key and business. */
describe('duplicating an order with an idempotency key', () => {
  const a = (): BusinessFixture => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const countOf = async (sql: string, parameters: readonly unknown[]): Promise<number> =>
    (await kit.http().sql<{ n: number }>(sql, [...parameters]))[0]?.n ?? 0;
  /** The business's orders, pending counter, `order.placed` outbox rows, creator rows and order-created activity rows. */
  const footprintOf = async (business: BusinessFixture) => ({
    orders: await countOf('SELECT count(*)::int AS n FROM cod_order WHERE "businessId" = $1', [business.businessId]),
    pending: await countOf(
      `SELECT coalesce(sum("count"), 0)::int AS n FROM order_counter WHERE "businessId" = $1 AND status = 'Pending'`,
      [business.businessId],
    ),
    placedEvents: await countOf(
      `SELECT count(*)::int AS n FROM outbox_event WHERE "businessId" = $1 AND topic = 'order.placed'`,
      [business.businessId],
    ),
    assignments: await countOf(
      `SELECT count(*)::int AS n FROM order_event WHERE "businessId" = $1 AND kind = 'assignment'`,
      [business.businessId],
    ),
    activity: await kit.http().activityCount(business, ACTIVITY_ACTIONS.ORDER_CREATED),
  });
  const grown = (before: Record<string, number>, after: Record<string, number>) =>
    Object.fromEntries(Object.entries(after).map(([field, n]) => [field, n - (before[field] ?? 0)]));
  const duplicate = (id: string, key: string, quantity = 1) =>
    kit.http().rest('POST', `/orders/${id}/duplicate`, bodyOf(kit.variantOf(store()), quantity), keyed(key));

  it('places once for a double submit of one key and answers the same order twice', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await footprintOf(a());
    const key = randomUUID();

    // Act
    const [first, second] = await Promise.all([duplicate(source.codOrderId, key), duplicate(source.codOrderId, key)]);
    const later = await duplicate(source.codOrderId, key);

    // Assert
    const orders = [first, second, later].map((answer) => [answer.status, fieldsOf(answer)]);
    expect(orders.map(([status]) => status)).toEqual([201, 201, 201]);
    expect(new Set(orders.map(([, order]) => JSON.stringify(order))).size).toBe(1);
    expect(fieldsOf(first)).toMatchObject({ status: 'pending' });
    expect(grown(before, await footprintOf(a()))).toEqual({
      orders: 1,
      pending: 1,
      placedEvents: 1,
      assignments: 1,
      activity: 1,
    });
  });

  it('places two orders for two keys, and refuses a key sent again with another body or source', async () => {
    // Arrange
    const source = await kit.place(store());
    const other = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await footprintOf(a());
    const key = randomUUID();

    // Act
    const first = await duplicate(source.codOrderId, key);
    const second = await duplicate(source.codOrderId, randomUUID());
    const otherBody = await duplicate(source.codOrderId, key, 2);
    const otherSource = await duplicate(other.codOrderId, key);

    // Assert
    expect([first.status, second.status]).toEqual([201, 201]);
    expect(fieldsOf(first)['id']).not.toBe(fieldsOf(second)['id']);
    expect([answerOf(otherBody), answerOf(otherSource)]).toEqual([
      [422, 'order-ops.idempotency-key-reused'],
      [422, 'order-ops.idempotency-key-reused'],
    ]);
    expect(grown(before, await footprintOf(a()))).toMatchObject({ orders: 2, placedEvents: 2, assignments: 2 });
  });

  it('refuses a duplicate without a key or with a key that is not a uuid, placing nothing', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await footprintOf(a());
    const path = `/orders/${source.codOrderId}/duplicate`;

    // Act
    const answers = [
      await kit.http().rest('POST', path, bodyOf(kit.variantOf(store()))),
      await kit.http().rest('POST', path, bodyOf(kit.variantOf(store())), keyed('not-a-uuid')),
    ];

    // Assert
    expect(answers.map(answerOf)).toEqual([
      [400, 'order-ops.idempotency-key-required'],
      [400, 'order-ops.idempotency-key-required'],
    ]);
    expect(await footprintOf(a())).toEqual(before);
  });

  it('places a new order in business B for a key business A already used (keys are per business)', async () => {
    // Arrange
    const b = suite.fixtures.b;
    const sourceA = await kit.place(store());
    const sourceB = await kit.place(b.stores[0]);
    const key = randomUUID();
    await kit.http().asOwner(a());
    const placedA = await duplicate(sourceA.codOrderId, key);
    await kit.http().asOwner(b);
    const beforeB = await footprintOf(b);

    // Act
    const placedB = await kit
      .http()
      .rest('POST', `/orders/${sourceB.codOrderId}/duplicate`, bodyOf(kit.variantOf(b.stores[0])), keyed(key));

    // Assert
    expect([placedA.status, placedB.status]).toEqual([201, 201]);
    expect(fieldsOf(placedB)['id']).not.toBe(fieldsOf(placedA)['id']);
    expect(grown(beforeB, await footprintOf(b))).toMatchObject({ orders: 1, placedEvents: 1 });
  });

  it('replays a key over the Admin API with the order it placed', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const document =
      'mutation ($id: String!, $input: DuplicateCodOrderInput!, $key: String!) { duplicateCodOrder(id: $id, input: $input, idempotencyKey: $key) { id orderNumber status } }';
    const variables = { id: source.codOrderId, input: bodyOf(kit.variantOf(store())), key: randomUUID() };

    // Act
    const first = await kit.gql(document, variables);
    const replay = await kit.gql(document, variables);

    // Assert
    expect([first.code, replay.code]).toEqual([undefined, undefined]);
    expect(replay.data).toEqual(first.data);
  });
});

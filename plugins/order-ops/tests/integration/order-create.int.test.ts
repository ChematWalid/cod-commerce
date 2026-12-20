import { DashboardOrderPlacer, SpamGateRegistry } from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, type SpamGateVerdict } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(971, 'test-order-create', {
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

const answerOf = (answer: RestAnswer): [number, unknown] => [answer.status, fieldsOf(answer)['code']];
const numberOf = (orderNumber: unknown): number => Number(String(orderNumber).replace(/\D/g, ''));

/** The administrator id of `business`'s owner, as `cod_order.assigneeId` holds it. */
const ownerIdOf = async (business: BusinessFixture): Promise<string> =>
  String(
    (
      await kit
        .http()
        .sql<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [business.owner.email])
    )[0]?.id,
  );

/** The order's `assignment` timeline rows (D4404, D4412). */
const creatorRowsOf = (codOrderId: string) =>
  kit
    .http()
    .sql<{ actorKind: string; actorId: number | null; payload: unknown }>(
      `SELECT "actorKind", "actorId", payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment'`,
      [codOrderId],
    );

/** P4.S3 Task 10 (D4110, D4300, D4301): a merchant creates an order by hand in the active store. */
describe('creating an order from the dashboard', () => {
  const a = (): BusinessFixture => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  let spamGateAsked = 0;

  beforeAll(() => {
    // Any ask would refuse the order: dashboard orders must never reach the spam gate.
    suite.app.get(SpamGateRegistry, { strict: false }).register({
      evaluate: (): Promise<SpamGateVerdict> => {
        spamGateAsked += 1;
        return Promise.resolve({ verdict: 'reject' });
      },
    });
  });

  const orderOf = (target: StoreFixture = store(), variantId = kit.variantOf(target), quantity = 1) => ({
    storeId: target.id,
    orderClient: CLIENT,
    orderItems: [{ variantId, quantity }],
  });
  const quoteOf = async (order: ReturnType<typeof orderOf>): Promise<number> =>
    Number(fieldsOf(await kit.http().rest('POST', '/orders/quote', order))['total']);
  const create = (body: unknown, key = randomUUID()) => kit.http().rest('POST', '/orders', body, keyed(key));
  const ordersOf = async (business: BusinessFixture): Promise<number> =>
    (
      await kit
        .http()
        .sql<{ n: number }>('SELECT count(*)::int AS n FROM cod_order WHERE "businessId" = $1', [business.businessId])
    )[0]?.n ?? 0;

  it('places a pending dashboard order at the quoted total, assigned to its creator, with its row, outbox event and activity', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf(store(), kit.variantOf(store()), 2);
    const total = await quoteOf(order);

    // Act
    const answer = await create({ ...order, expectedTotal: total });

    // Assert
    expect(answer.status).toBe(201);
    const { id, orderNumber, status } = fieldsOf(answer) as { id: string; orderNumber: string; status: string };
    expect(status).toBe('pending');
    expect(await kit.rowOf(id)).toMatchObject({
      status: 'Pending',
      storeId: store().id,
      channel: 'dashboard',
      quoteHash: null,
      assigneeId: await ownerIdOf(a()),
      itemCount: 2,
      total,
      orderNumber,
    });
    const [event] = await kit
      .http()
      .sql<{ topic: string; payload: Record<string, unknown> }>(
        'SELECT topic, payload FROM outbox_event WHERE "aggregateId" = $1',
        [id],
      );
    expect(event).toMatchObject({ topic: 'order.placed', payload: { quoteHash: null, channel: 'dashboard' } });
    expect(await kit.http().activityCount(a(), ACTIVITY_ACTIONS.ORDER_CREATED)).toBeGreaterThanOrEqual(1);
    expect(spamGateAsked).toBe(0);
    expect(await creatorRowsOf(id)).toEqual([
      {
        actorKind: 'staff',
        actorId: Number(await ownerIdOf(a())),
        payload: {
          fromAssigneeId: null,
          toAssigneeId: await ownerIdOf(a()),
          how: 'auto',
          reason: 'creator',
          ruleId: null,
          hop: null,
        },
      },
    ]);
  });

  it('refuses a store other than the active one, or outside the business, placing nothing (403)', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const before = await ordersOf(a());
    const otherStore = a().stores[1];
    const foreignStore = suite.fixtures.b.stores[0];

    // Act
    const answers = [
      await create({ ...orderOf(otherStore), expectedTotal: 0 }),
      await create({ ...orderOf(store()), storeId: foreignStore.id, expectedTotal: 0 }),
      await kit.http().rest('POST', '/orders/quote', orderOf(otherStore)),
    ];

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([403, 403, 403]);
    expect(await ordersOf(a())).toBe(before);
  });

  it('refuses a member without orders.create on the store, and one whose role reaches only another store (403)', async () => {
    // Arrange
    const order = orderOf();
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);
    const withoutCreate = await create({ ...order, expectedTotal: 0 });
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.create'], [a().stores[1]]);

    // Act
    const otherStoreOnly = await create({ ...order, expectedTotal: 0 });

    // Assert
    expect([withoutCreate.status, otherStoreOnly.status]).toEqual([403, 403]);
  });

  it.each([
    ['no line', { orderItems: [] }],
    ['no name', { orderClient: { ...CLIENT, name: '' } }],
    ['no phone', { orderClient: { ...CLIENT, phone: '' } }],
    ['no wilaya', { orderClient: { ...CLIENT, wilayaCode: '' } }],
    ['no commune', { orderClient: { ...CLIENT, communeOns: '' } }],
    ['no delivery method', { orderClient: { ...CLIENT, deliveryType: undefined } }],
    ['a line price', { orderItems: [{ variantId: '1', quantity: 1, unitPrice: 1 }] }],
    ['no expected total', { expectedTotal: undefined }],
  ])('refuses %s as invalid input (400)', async (_case, change) => {
    // Arrange
    await kit.http().asOwner(a());

    // Act
    const answer = await create({ ...orderOf(), expectedTotal: 1, ...change });

    // Assert
    expect(answerOf(answer)).toEqual([400, 'order-ops.invalid-input']);
  });

  it('refuses a create without an idempotency key (400)', async () => {
    // Arrange
    await kit.http().asOwner(a());

    // Act
    const answer = await kit.http().rest('POST', '/orders', { ...orderOf(), expectedTotal: 1 });

    // Assert
    expect(answerOf(answer)).toEqual([400, 'order-ops.idempotency-key-required']);
  });

  it("refuses a forged variant of business B, a stale total and another store's variant, burning no order number", async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf();
    const total = await quoteOf(order);
    const first = fieldsOf(await create({ ...order, expectedTotal: total }));
    const forged = orderOf(store(), kit.variantOf(suite.fixtures.b.stores[0]));
    const otherStores = orderOf(store(), kit.variantOf(a().stores[1]));

    // Act
    const refused = [
      await create({ ...forged, expectedTotal: total }),
      await create({ ...otherStores, expectedTotal: total }),
      await create({ ...order, expectedTotal: total + 1 }),
    ];
    const next = fieldsOf(await create({ ...order, expectedTotal: total }));

    // Assert
    expect(refused.map(answerOf)).toEqual([
      [422, 'order-ops.order-out-of-stock'],
      [422, 'order-ops.order-out-of-stock'],
      [409, 'order-ops.order-total-changed'],
    ]);
    expect(numberOf(next['orderNumber'])).toBe(numberOf(first['orderNumber']) + 1);
  });

  it('refuses a price change between the quote and the placement, rolling it all back; the same key then places', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf();
    const total = await quoteOf(order);
    const first = fieldsOf(await create({ ...order, expectedTotal: total }));
    const before = await ordersOf(a());
    const placer = suite.app.get(DashboardOrderPlacer, { strict: false });
    const quote = placer.quote.bind(placer);
    const repriced = vi
      .spyOn(placer, 'quote')
      .mockImplementation(async (...args) => ({ ...(await quote(...args)), total: total + 100 }));
    const key = randomUUID();

    // Act
    const refused = await create({ ...order, expectedTotal: total }, key);
    const rowsAfterRefusal = await ordersOf(a());
    repriced.mockRestore();
    const retried = await create({ ...order, expectedTotal: total }, key);

    // Assert
    expect(answerOf(refused)).toEqual([409, 'order-ops.order-total-changed']);
    expect(rowsAfterRefusal).toBe(before);
    expect(retried.status).toBe(201);
    expect(numberOf(fieldsOf(retried)['orderNumber'])).toBe(numberOf(first['orderNumber']) + 1);
  });

  it('places once for a double submit of one key and answers the same order', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf();
    const body = { ...order, expectedTotal: await quoteOf(order) };
    const before = await ordersOf(a());
    const key = randomUUID();

    // Act
    const answers = await Promise.all([create(body, key), create(body, key)]);
    const reused = await create({ ...body, orderItems: [{ variantId: kit.variantOf(store()), quantity: 2 }] }, key);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([201, 201]);
    expect(fieldsOf(answers[0])).toEqual(fieldsOf(answers[1]));
    expect(answerOf(reused)).toEqual([422, 'order-ops.idempotency-key-reused']);
    expect(await ordersOf(a())).toBe(before + 1);
  });

  it('mirrors the quote and the create on the Admin API', async () => {
    // Arrange
    await kit.http().asOwner(a());
    const order = orderOf();

    // Act
    const quote = await kit.gql('query ($input: CodOrderQuoteInput!) { codOrderQuote(input: $input) { total } }', {
      input: order,
    });
    const total = (quote.data?.['codOrderQuote'] as { total: number } | undefined)?.total ?? -1;
    const created = await kit.gql(
      'mutation ($input: CreateCodOrderInput!, $key: String!) { createCodOrder(input: $input, idempotencyKey: $key) { id status } }',
      { input: { ...order, expectedTotal: total }, key: randomUUID() },
    );
    const stale = await kit.gql(
      'mutation ($input: CreateCodOrderInput!, $key: String!) { createCodOrder(input: $input, idempotencyKey: $key) { id } }',
      { input: { ...order, expectedTotal: total + 1 }, key: randomUUID() },
    );

    // Assert
    expect([quote.code, created.code, stale.code]).toEqual([undefined, undefined, 'order-ops.order-total-changed']);
    expect(created.data?.['createCodOrder']).toMatchObject({ status: 'pending' });
    expect(spamGateAsked).toBe(0);
  });
});

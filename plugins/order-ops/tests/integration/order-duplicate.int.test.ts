import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { createHash, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { keyed, orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(970, 'test-order-duplicate', {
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

const bodyOf = (variantId: string, quantity = 1, item: Record<string, unknown> = {}) => ({
  orderClient: CLIENT,
  orderItems: [{ variantId, quantity, ...item }],
});

const codeOf = (answer: RestAnswer): unknown => fieldsOf(answer)['code'];

describe('duplicating an order (P4.S1 Task 11, D4110)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const ordersOf = async (businessId: string): Promise<number> =>
    (
      await kit
        .http()
        .sql<{ n: number }>('SELECT count(*)::int AS n FROM cod_order WHERE "businessId" = $1', [businessId])
    )[0]?.n ?? 0;
  /** The merchant changes the variant's list price (test-only SQL on its channel price rows). */
  const setPrice = async (variantId: string, price: number): Promise<void> => {
    await kit.http().sql('UPDATE product_variant_price SET price = $1 WHERE "variantId" = $2', [price, variantId]);
  };

  it('prefills the buyer and cart with the placed total beside the total at the changed price, writing nothing', async () => {
    // Arrange
    const order = await kit.place(store(), 2);
    const placed = await kit.rowOf(order.codOrderId);
    await kit.http().asOwner(a());
    await setPrice(kit.variantOf(store()), 3_100);
    const before = await ordersOf(a().businessId);

    // Act
    const answer = await kit.http().rest('GET', `/orders/${order.codOrderId}/duplicate-prefill`);
    await setPrice(kit.variantOf(store()), 2_500);

    // Assert
    expect(answer.status).toBe(200);
    const prefill = fieldsOf(answer);
    expect(prefill).toMatchObject({
      client: { ...CLIENT, address: null, note: null },
      items: [{ variantId: kit.variantOf(store()), quantity: 2 }],
      deliveryAgentId: null,
      original: { total: placed['total'] },
      copiedFrom: placed['orderNumber'],
    });
    const calculated = prefill['calculated'] as { total: number; shipping: number };
    expect(calculated.total).toBe(Number(placed['total']) + 2 * (3_100 - 2_500));
    expect(await ordersOf(a().businessId)).toBe(before);
  });

  it('places a new pending order with its own number, row, outbox event and stock, leaving the source alone', async () => {
    // Arrange
    const source = await kit.place(store());
    const sourceRow = await kit.rowOf(source.codOrderId);
    await kit.http().asOwner(a());
    const stockBefore = await kit.stockOf(kit.variantOf(store()));

    // Act
    const answer = await kit
      .http()
      .rest('POST', `/orders/${source.codOrderId}/duplicate`, bodyOf(kit.variantOf(store()), 2), keyed());

    // Assert
    expect(answer.status).toBe(201);
    const { id, orderNumber, status } = fieldsOf(answer) as { id: string; orderNumber: string; status: string };
    expect([status, id === source.codOrderId, orderNumber === sourceRow['orderNumber']]).toEqual([
      'pending',
      false,
      false,
    ]);
    expect(await kit.rowOf(id)).toMatchObject({
      status: 'Pending',
      quoteHash: null,
      source: 'dashboard',
      channel: 'dashboard',
      deviceId: null,
      itemCount: 2,
      orderNumber,
    });
    expect(await kit.topicsOf(id)).toEqual(['order.placed']);
    const [event] = await kit
      .http()
      .sql<{ payload: Record<string, unknown>; dedupeKey: string | null }>(
        'SELECT payload, "dedupeKey" FROM outbox_event WHERE "aggregateId" = $1',
        [id],
      );
    expect(event).toMatchObject({ dedupeKey: null, payload: { quoteHash: null, channel: 'dashboard', orderNumber } });
    expect((await kit.stockOf(kit.variantOf(store()))).allocated).toBe(stockBefore.allocated + 2);
    expect(await kit.rowOf(source.codOrderId)).toEqual(sourceRow);
    expect(await kit.http().activityCount(a(), ACTIVITY_ACTIONS.ORDER_CREATED)).toBe(1);
    const [owner] = await kit
      .http()
      .sql<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [a().owner.email]);
    expect((await kit.rowOf(id))['assigneeId']).toBe(String(owner?.id));
    const creatorRows = await kit
      .http()
      .sql<{ payload: unknown }>(`SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'assignment'`, [
        id,
      ]);
    expect(creatorRows.map(({ payload }) => payload)).toEqual([
      {
        fromAssigneeId: null,
        toAssigneeId: String(owner?.id),
        how: 'auto',
        reason: 'creator',
        ruleId: null,
        hop: null,
      },
    ]);
  });

  it("gives the copy its source's carrier, which the prefill shows and the client cannot choose", async () => {
    // Arrange: the store's default changed since the source was placed
    const source = await kit.place(store());
    await kit.http().sql('UPDATE cod_order SET "carrierAccountId" = 7001 WHERE id = $1', [source.codOrderId]);
    await kit.http().sql('UPDATE store SET "defaultCarrierId" = 7002 WHERE id = $1', [store().id]);
    await kit.http().asOwner(a());
    const path = `/orders/${source.codOrderId}/duplicate`;
    const body = bodyOf(kit.variantOf(store()));

    // Act
    const prefill = await kit.http().rest('GET', `${path}-prefill`);
    const placed = await kit.http().rest('POST', path, body, keyed());
    const chosen = await kit.http().rest('POST', path, { ...body, deliveryAgentId: '7003' }, keyed());
    await kit.http().sql('UPDATE store SET "defaultCarrierId" = NULL WHERE id = $1', [store().id]);

    // Assert
    expect(fieldsOf(prefill)).toMatchObject({ deliveryAgentId: '7001' });
    expect(await kit.rowOf(fieldsOf(placed)['id'] as string)).toMatchObject({ carrierAccountId: '7001' });
    expect([chosen.status, codeOf(chosen)]).toEqual([400, 'order-ops.invalid-input']);
  });

  it('refuses client prices and totals, a variant of another business, and a cart beyond the stock, placing nothing', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());
    const before = await ordersOf(a().businessId);
    const variant = kit.variantOf(store());
    const path = `/orders/${source.codOrderId}/duplicate`;

    // Act
    const answers = [
      await kit.http().rest('POST', path, bodyOf(variant, 1, { unitPrice: 1 }), keyed()),
      await kit.http().rest('POST', path, { ...bodyOf(variant), total: 1 }, keyed()),
      await kit.http().rest('POST', path, bodyOf(kit.variantOf(suite.fixtures.b.stores[0])), keyed()),
      await kit.http().rest('POST', path, bodyOf(kit.variantOf(a().stores[1])), keyed()),
      await kit.http().rest('POST', path, bodyOf(variant, 999), keyed()),
    ];

    // Assert
    expect(answers.map((answer) => [answer.status, codeOf(answer)])).toEqual([
      [400, 'order-ops.invalid-input'],
      [400, 'order-ops.invalid-input'],
      [422, 'order-ops.order-out-of-stock'],
      [422, 'order-ops.order-out-of-stock'],
      [422, 'order-ops.order-out-of-stock'],
    ]);
    expect(await ordersOf(a().businessId)).toBe(before);
  });

  it('needs orders.create on the order store for the prefill and the duplicate', async () => {
    // Arrange
    const source = await kit.place(store());
    const variant = kit.variantOf(store());
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);

    // Act
    const refused = [
      await kit.http().rest('GET', `/orders/${source.codOrderId}/duplicate-prefill`),
      await kit.http().rest('POST', `/orders/${source.codOrderId}/duplicate`, bodyOf(variant), keyed()),
    ];
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.create']);
    const allowed = [
      await kit.http().rest('GET', `/orders/${source.codOrderId}/duplicate-prefill`),
      await kit.http().rest('POST', `/orders/${source.codOrderId}/duplicate`, bodyOf(variant), keyed()),
    ];

    // Assert
    expect(refused.map((answer) => answer.status)).toEqual([403, 403]);
    expect(allowed.map((answer) => answer.status)).toEqual([200, 201]);
  });

  it("keeps a storefront order's quote claim beside null-hash duplicates (D3409)", async () => {
    // Arrange
    const variantId = kit.variantOf(store());
    const { draft } = await aQuotedDraft(suite.app, a(), store(), { variantId });
    const first = await submit(suite.app, store().id, draft);
    await kit.http().asOwner(a());
    await kit.http().rest('POST', `/orders/${accepted(first).id}/duplicate`, bodyOf(variantId), keyed());

    // Act
    const reused = await submit(suite.app, store().id, { ...draft, deviceId: randomUUID() });

    // Assert
    expect(first.status).toBe(201);
    expect(await kit.rowOf(accepted(first).id)).toMatchObject({
      quoteHash: createHash('sha256').update(draft.quoteToken).digest('hex'),
    });
    expect(reused).toEqual({ status: 409, body: { code: 'QUOTE_USED' } });
  });

  it('mirrors the prefill and the duplicate on the Admin API', async () => {
    // Arrange
    const source = await kit.place(store());
    await kit.http().asOwner(a());

    // Act
    const prefill = await kit.gql(
      'query ($id: String!) { codOrderDuplicatePrefill(id: $id) { copiedFrom items { variantId quantity } } }',
      {
        id: source.codOrderId,
      },
    );
    const placed = await kit.gql(
      'mutation ($id: String!, $input: DuplicateCodOrderInput!, $key: String!) { duplicateCodOrder(id: $id, input: $input, idempotencyKey: $key) { id status } }',
      { id: source.codOrderId, input: bodyOf(kit.variantOf(store())), key: randomUUID() },
    );

    // Assert
    expect(prefill.code).toBeUndefined();
    expect(prefill.data?.['codOrderDuplicatePrefill']).toMatchObject({
      items: [{ variantId: kit.variantOf(store()), quantity: 1 }],
    });
    expect(placed.data?.['duplicateCodOrder']).toMatchObject({ status: 'pending' });
  });
});

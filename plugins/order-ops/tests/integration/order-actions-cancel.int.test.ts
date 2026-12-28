import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture } from '@cod/testing';
import gql from 'graphql-tag';
import { describe, expect, it } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(964, 'test-order-actions-cancel', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);

/** Saves the business's "require a reason" switch as its owner. */
const requireReason = async (business: BusinessFixture, required: boolean): Promise<void> => {
  await kit.http().asOwner(business);
  await kit.http().rest('PUT', '/order-settings', { requireCancelReason: required, useLabelStatuses: false });
};

/** Adds a cancel reason to the signed-in business; its id. */
const aReason = async (name: string, askForNote = false): Promise<string> =>
  String(fieldsOf(await kit.http().rest('POST', '/cancel-reasons', { name, color: 'red', askForNote }))['id']);

describe('the cancel and restore actions (P4.S1 Task 9, ADR 0009)', () => {
  it('cancels at once with no reason given when the business has none, even with a reason required', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const order = await kit.place(b.stores[0]);
    await requireReason(b, true);

    // Act
    const answer = await kit.rest('POST', `/orders/cancel/${order.codOrderId}`, {});

    // Assert
    expect([answer.status, fieldsOf(answer)['status'], fieldsOf(answer)['cancelReasonId']]).toEqual([
      200,
      'canceled',
      null,
    ]);
  });

  it('applies the cancel policy before moving: required, note, archived and foreign reasons', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    await kit.http().asOwner(b);
    const foreign = await aReason('Theirs');
    const order = await kit.place(a.stores[0]);
    await requireReason(a, true);
    const noted = await aReason('Other', true);
    const archived = await aReason('Old');
    await kit.http().rest('DELETE', `/cancel-reasons/${archived}`);
    const cancel = (body: unknown) => kit.rest('POST', `/orders/cancel/${order.codOrderId}`, body);

    // Act
    const answers = [
      await cancel({}),
      await cancel({ cancelReasonId: noted }),
      await cancel({ cancelReasonId: archived }),
      await cancel({ cancelReasonId: foreign }),
    ];

    // Assert
    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([
      [422, 'order-ops.cancel-reason-required'],
      [422, 'order-ops.cancel-note-required'],
      [422, 'order-ops.cancel-reason-archived'],
      [404, 'order-ops.cancel-reason-unknown'],
    ]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending', cancelReasonId: null });
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed']);
  });

  it('refuses a body key the cancel does not take, so no request waives a required reason (D4705)', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const order = await kit.place(b.stores[1]);
    await requireReason(b, true);
    await aReason('Changed mind');

    // Act
    const answer = await kit.rest('POST', `/orders/cancel/${order.codOrderId}`, { reasonWaived: true });

    // Assert
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([400, 'order-ops.invalid-input']);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending' });
  });

  it('records the chosen reason and note, and the restore brings the order and its stock back once', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const store = a.stores[0];
    await requireReason(a, false);
    const reason = await aReason('Moved away', true);
    const before = await kit.stockOf(kit.variantOf(store));
    const order = await kit.place(store, 2);

    // Act
    const cancelled = await kit.rest('POST', `/orders/cancel/${order.codOrderId}`, {
      cancelReasonId: reason,
      note: 'Left the wilaya',
    });
    const released = await kit.stockOf(kit.variantOf(store));
    const restored = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'pending' });
    const again = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'pending' });

    // Assert
    expect(fieldsOf(cancelled)).toMatchObject({ status: 'canceled', cancelReasonId: reason });
    expect(released).toEqual(before);
    expect([fieldsOf(restored)['status'], fieldsOf(again)['status']]).toEqual(['pending', 'pending']);
    expect(await kit.stockOf(kit.variantOf(store))).toEqual({ ...before, allocated: before.allocated + 2 });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Pending', cancelReasonId: null });
    expect(await kit.eventsOf(order.codOrderId)).toEqual(['Pending>Cancelled/staff', 'Cancelled>Pending/staff']);
  });

  it('refuses a restore whose units were sold meanwhile, and a restore of a confirmed order', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const store = a.stores[1];
    await kit.http().asOwner(a, store);
    const { onHand, allocated } = await kit.stockOf(kit.variantOf(store));
    const order = await kit.place(store, 2);
    await kit.rest('POST', `/orders/cancel/${order.codOrderId}`, {});
    await kit.place(store, onHand - allocated - 1);
    const confirmed = await kit.place(store, 1);
    await kit.rest('POST', `/orders/confirm/${confirmed.codOrderId}`);

    // Act
    const soldOut = await kit.rest('PATCH', `/orders/${order.codOrderId}`, { status: 'pending' });
    const notCancelled = await kit.rest('PATCH', `/orders/${confirmed.codOrderId}`, { status: 'pending' });

    // Assert
    expect([soldOut.status, fieldsOf(soldOut)['code']]).toEqual([422, 'order-ops.restore-out-of-stock']);
    expect([notCancelled.status, fieldsOf(notCancelled)['code']]).toEqual([409, 'order-ops.illegal-transition']);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Cancelled' });
  });
});

describe("the cancelOrder mutation of Vendure's Admin API (issue 782)", () => {
  const CANCEL_IN_VENDURE = gql`
    mutation CancelInVendure($input: CancelOrderInput!) {
      cancelOrder(input: $input) {
        __typename
      }
    }
  `;
  const CALLERS = {
    'the superadmin': () => suite.environment.adminClient.asSuperAdmin(),
    'a member who may cancel orders': () => kit.http().asMember(suite.fixtures.a, ['orders.view', 'orders.cancel']),
  };

  const placedIn = async (business: BusinessFixture) => {
    const order = await kit.place(business.stores[0], 2);
    const [line] = await kit
      .http()
      .sql<{ id: string }>('SELECT id::text AS id FROM order_line WHERE "orderId" = $1', [order.orderId]);
    return { ...order, lineId: String(line?.id) };
  };
  const writtenIn = async ({ businessId, stores: [store] }: BusinessFixture) => ({
    rows: await kit.businessRowsOf(businessId),
    stock: await kit.stockOf(kit.variantOf(store)),
    lines: await kit.http().sql(
      `SELECT line.id, line.quantity, "order".state FROM order_line line JOIN "order" ON "order".id = line."orderId"
         JOIN cod_order ON cod_order."orderId" = "order".id WHERE cod_order."businessId" = $1 ORDER BY line.id`,
      [businessId],
    ),
    movements: await kit
      .http()
      .sql('SELECT id FROM stock_movement WHERE "productVariantId" = $1 ORDER BY id', [kit.variantOf(store)]),
  });

  it.each(Object.entries(CALLERS))(
    'refuses %s, for a whole order and for some units, in both businesses, and writes nothing',
    async (_caller, signIn) => {
      const { a, b } = suite.fixtures;
      const orders = [await placedIn(a), await placedIn(b)];
      await signIn();
      const before = [await writtenIn(a), await writtenIn(b)];
      const cancel = (input: object, languageCode: 'en' | 'ar') =>
        suite.environment.adminClient.query(CANCEL_IN_VENDURE, { input }, { languageCode });

      for (const { orderId, lineId } of orders) {
        const someUnits = { orderId, lines: [{ orderLineId: lineId, quantity: 1 }] };
        await expect(cancel({ orderId }, 'en')).rejects.toThrow(en.error['order-ops-vendure-cancel-refused']);
        await expect(cancel(someUnits, 'ar')).rejects.toThrow(ar.error['order-ops-vendure-cancel-refused']);
      }

      expect([await writtenIn(a), await writtenIn(b)]).toEqual(before);
    },
  );

  it('leaves our own cancel working on the order it refused', async () => {
    const { a } = suite.fixtures;
    const unplaced = await kit.stockOf(kit.variantOf(a.stores[0]));
    const { codOrderId, orderId } = await placedIn(a);
    await requireReason(a, false);
    const refused = await kit.gql('mutation ($id: ID!) { cancelOrder(input: { orderId: $id }) { __typename } }', {
      id: orderId,
    });

    const answer = await kit.rest('POST', `/orders/cancel/${codOrderId}`, {});

    expect(refused.code).toBe('order-ops.vendure-cancel-refused');
    expect([answer.status, fieldsOf(answer)['status']]).toEqual([200, 'canceled']);
    expect(await kit.stockOf(kit.variantOf(a.stores[0]))).toEqual(unplaced);
  });
});

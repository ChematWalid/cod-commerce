import { TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import {
  type ConfirmedOrder,
  dispatchKit,
  dispatchSuite,
  fakes,
} from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(1003, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };
const { takenOver } = takeoverKit(suite, dispatching);

const VIEWER = ['orders.view', 'orders.view-all', 'tracking.view', 'tracking.view-all'] as const;

describe('an order left Confirmed though its parcel was delivered (#636)', { timeout: TEST_TIMEOUT_MS }, () => {
  // The carrier reports its parcels itself: closing the order is not setting the parcel's stage.
  beforeAll(() => {
    Object.assign(fakes.finds.capabilities, { manualStatus: false });
  });

  const deliver = ({ codOrderId }: ConfirmedOrder) => kit.api().rest('POST', pathOf(R.deliver, codOrderId), {});
  const detail = async ({ codOrderId }: ConfirmedOrder) =>
    (await kit.api().rest('GET', pathOf(R.parcel, codOrderId))).body;

  /** An admin marked the fulfilment delivered while the carrier took the parcel; then the carrier delivered it. */
  const leftOpen = async () => {
    const { order, parcelId } = await kit.acceptedThen((moved) => kit.moveFulfilment(moved, 'Delivered'));
    await kit.hear(parcelId, 'delivered');
    await kit.api().asOwner(suite.fixtures.a);
    return { order, parcelId };
  };

  /** All that closing the order may change, and the stock it must not. */
  const stateOf = async (order: ConfirmedOrder) => {
    const payments = await kit
      .api()
      .sql<{ state: string }>('SELECT state FROM payment WHERE "orderId" = $1', [order.orderId]);
    const topics = await kit
      .api()
      .sql<{ topic: string }>(`SELECT topic FROM outbox_event WHERE "aggregateId" = $1 AND topic = 'order.delivered'`, [
        order.codOrderId,
      ]);
    return {
      status: (await kit.orderRowOf(order))['status'],
      payments: payments.map(({ state }) => state),
      delivered: topics.length,
      stock: await kit.stockIn(),
      moves: await kit.movementsOf(order),
    };
  };

  it('is brought to Delivered by a member, its cash settled once and its stock left alone', async () => {
    // Arrange
    const { order, parcelId } = await leftOpen();
    const before = await stateOf(order);
    const offered = await detail(order);

    // Act
    const closed = await deliver(order);
    const after = await stateOf(order);
    const again = await deliver(order);

    // Assert
    expect(before).toMatchObject({ status: 'Confirmed', payments: ['Authorized'], delivered: 0 });
    expect(offered).toMatchObject({ canCloseOrder: true, canDeliver: false });
    expect([closed.status, closed.body]).toMatchObject([201, { status: 'Delivered', canCloseOrder: false }]);
    expect(after).toEqual({ ...before, status: 'Delivered', payments: ['Settled'], delivered: 1 });
    expect([again.status, again.body['code']]).toEqual([409, C.PARCEL_FINISHED]);
    expect(await stateOf(order)).toEqual(after);
    expect(await kit.historyOf(parcelId)).toEqual(['delivered']);
    const moves = await kit.api().sql(
      `SELECT "from", "to", "actorKind" AS by, "actorId" IS NOT NULL AS named FROM order_event
         WHERE "codOrderId" = $1 ORDER BY id DESC LIMIT 2`,
      [order.codOrderId],
    );
    expect(moves).toEqual([
      { from: 'Shipped', to: 'Delivered', by: 'staff', named: true },
      { from: 'Confirmed', to: 'Shipped', by: 'staff', named: true },
    ]);
  });

  it('settles once when two members ask at once', async () => {
    // Arrange
    const { order } = await leftOpen();

    // Act
    const answers = await Promise.all([deliver(order), deliver(order)]);

    // Assert
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await stateOf(order)).toMatchObject({ status: 'Delivered', payments: ['Settled'], delivered: 1 });
  });

  it('is refused, and nothing changes, when no fulfilment holds its units as delivered', async () => {
    // Arrange: not confirmed when the carrier turned out to have its parcel, so nothing was opened for it
    const move = (orderId: string, state: 'Pending' | 'Confirmed') =>
      orders.move(suite.fixtures.a.stores[0], orderId, state);
    const { order, parcelId } = await takenOver(({ orderId }) => move(orderId, 'Pending'));
    await move(order.orderId, 'Confirmed');
    await kit.hear(parcelId, 'delivered');
    await kit.api().asOwner(suite.fixtures.a);
    const before = await stateOf(order);
    expect(before).toMatchObject({ status: 'Confirmed' });

    // Act
    const refused = await deliver(order);

    // Assert
    expect([refused.status, refused.body['code']]).toEqual([409, C.ORDER_NOT_CLOSABLE]);
    expect(await stateOf(order)).toEqual(before);
  });

  it('asks the right to mark orders delivered, the reach of the order, and the same business', async () => {
    // Arrange
    const { order } = await leftOpen();
    const before = await stateOf(order);

    // Act
    await kit.api().asMember(suite.fixtures.a, VIEWER);
    const offered = await detail(order);
    const forbidden = await deliver(order);
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'tracking.view', 'orders.mark-delivered']);
    const unassigned = await deliver(order);
    await kit.api().asOwner(suite.fixtures.b);
    const byB = await deliver(order);

    // Assert
    expect(offered).toMatchObject({ canCloseOrder: false });
    expect([forbidden.status, unassigned.status, byB.status]).toEqual([403, 404, 404]);
    expect(await stateOf(order)).toEqual(before);
  });
});

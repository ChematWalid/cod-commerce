import { isGraphQlErrorResult, manualFulfillmentHandler, OrderService } from '@vendure/core';
import { orderOf, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { type ActionCarrier, trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(985, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };
const { takenOver } = takeoverKit(suite, dispatching);

const NOTHING_TRACKED = {
  trackingNumber: null,
  dispatchedAt: null,
  trackingStatus: null,
  rawTrackingStatus: null,
  trackingStatusSince: null,
  lateSince: null,
  endId: null,
  hasCourierNotes: false,
};

/** Asks for the undispatch and, for a carrier on the network, runs its job. */
async function undispatched(kind: ActionCarrier, { id, parcelId }: { id: string; parcelId: string }) {
  const { results } = await kit.asked('undispatch', id);
  if (kind === 'finds') await kit.run(parcelId);
  return results;
}

/** The units the order holds and has sold, from the ledger. */
const unitsOf = async (order: ConfirmedOrder) => {
  const moves = await kit.movementsOf(order);
  const sum = (...types: string[]) =>
    moves.filter(({ type }) => types.includes(type)).reduce((units, { quantity }) => units + quantity, 0);
  return { sold: 0 - sum('SALE', 'CANCELLATION'), moves: moves.length };
};

describe('undispatch after hand moves in Vendure (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('refuses an order already delivered by hand, and asks the carrier nothing', async () => {
    // Arrange
    const { id, order } = await kit.dispatched();
    await kit.moveFulfilment(order, 'Delivered');

    // Act
    const { results } = await kit.asked('undispatch', id);

    // Assert
    expect(results).toEqual([{ id, status: 'failed', code: C.PARCEL_FINISHED }]);
    expect(kit.carrier.asked).toEqual([]);
  });

  it('gives back the units of the fulfilment an admin sent before the carrier turned out to have the parcel', async () => {
    const { order, parcelId } = await takenOver(async (moved) => {
      const admin = await storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');
      const { lines } = await orderOf(suite.app, admin, moved.orderId);
      const made = await suite.app.get(OrderService).createFulfillment(admin, {
        lines: lines.map((line) => ({ orderLineId: line.id, quantity: line.quantity })),
        handler: { code: manualFulfillmentHandler.code, arguments: [{ name: 'method', value: 'by hand' }] },
      });
      if (isGraphQlErrorResult(made)) throw new Error(made.message);
      await kit.moveFulfilment(moved, 'Shipped');
    });
    await kit.asked('undispatch', order.codOrderId);

    await kit.run(parcelId);

    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
    expect((await kit.fulfilmentsOf(order)).map(({ state }) => state)).toEqual(['Cancelled', 'Cancelled']);
  });
});

describe('undispatching a parcel whose order moved by hand', { timeout: TEST_TIMEOUT_MS }, () => {
  it('cancels at the carrier and leaves an order cancelled before its parcel was found, and its stock, alone', async () => {
    const { order, parcelId } = await takenOver(kit.cancelOrder);
    const before = { stock: await kit.stockIn(), units: await unitsOf(order) };

    const results = await undispatched('finds', { id: order.codOrderId, parcelId });

    expect(results).toMatchObject([{ status: 'open' }]);
    expect(kit.carrier.asked).toEqual(['cancel']);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'undispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Cancelled', ...NOTHING_TRACKED });
    expect({ stock: await kit.stockIn(), units: await unitsOf(order) }).toEqual(before);
  });

  it.each<ActionCarrier>(['finds', 'idempotent'])(
    'gives a Confirmed order whose fulfilment was marked delivered its units back once (%s)',
    async (kind) => {
      // Arrange
      const { order, parcelId } = await kit.acceptedThen((moved) => kit.moveFulfilment(moved, 'Delivered'), kind);
      const { onHand, allocated } = await kit.stockIn();

      // Act
      await undispatched(kind, { id: order.codOrderId, parcelId });

      // Assert
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'undispatched' });
      expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
      expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
      expect(await kit.stockIn()).toEqual({ onHand: onHand + 1, allocated: allocated + 1 });
    },
  );
});

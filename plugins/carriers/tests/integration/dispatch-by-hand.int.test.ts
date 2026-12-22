import { isGraphQlErrorResult, OrderService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { refusing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from './dispatch-kit';
import { parcelsOf } from './dispatch-parcels';

const suite = dispatchSuite(983);
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

const adminContext = () => storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');

/** Moves the order's one live fulfilment through `states` on Vendure's own screens. */
async function moveFulfilment(order: ConfirmedOrder, ...states: ('Shipped' | 'Delivered' | 'Cancelled')[]) {
  const live = (await kit.fulfilmentsOf(order)).find(({ state }) => state !== 'Cancelled');
  for (const state of states) {
    const result = await suite.app
      .get(OrderService)
      .transitionFulfillmentToState(await adminContext(), live?.id ?? '', state);
    if (isGraphQlErrorResult(result)) throw new Error(JSON.stringify(result));
  }
}

async function cancelOrder({ orderId }: ConfirmedOrder): Promise<void> {
  const result = await suite.app.get(OrderService).cancelOrder(await adminContext(), { orderId });
  if (isGraphQlErrorResult(result)) throw new Error(JSON.stringify(result));
}

/** Runs the job of a parcel the carrier takes while an admin does `byHand`, before we can ship its order. */
async function acceptedThen(byHand: (order: ConfirmedOrder) => Promise<void>) {
  const { order, parcelId, atCarrier } = await aParcel('finds');
  const settlement = suite.app.get(ParcelSettlement);
  const ship = settlement.ship.bind(settlement);
  vi.spyOn(settlement, 'ship').mockImplementationOnce(async (...args) => {
    await byHand(order);
    return ship(...args);
  });
  await kit.run(parcelId);
  expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
  const parcel = await kit.rowOf(parcelId);
  return { order, parcel, trackingNumber: parcel['trackingNumber'] };
}

/** What the carrier took is at the carrier, whatever an admin did to the order meanwhile. */
describe('an order moved by hand while the carrier takes its parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each<[string, (order: ConfirmedOrder) => Promise<void>, string]>([
    [
      'its fulfilment, then the order, cancelled',
      async (order) => {
        await moveFulfilment(order, 'Cancelled');
        await cancelOrder(order);
      },
      'Cancelled',
    ],
    ['cancelled with its fulfilment still open', cancelOrder, 'Shipped'],
  ])('is dispatched with its number, stays Cancelled and tells nobody it left (%s)', async (_case, byHand, state) => {
    // Act
    const { order, parcel, trackingNumber } = await acceptedThen(byHand);

    // Assert
    expect(parcel).toMatchObject({ state: 'dispatched', trackingNumber: expect.stringMatching(/^T-/) as string });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Cancelled', trackingNumber });
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state }]);
    expect(await kit.eventsOf(order)).toEqual([]);
  });

  it.each<[string, (order: ConfirmedOrder) => Promise<void>]>([
    [
      'its fulfilment, then the order, cancelled',
      async (order) => {
        await moveFulfilment(order, 'Cancelled');
        await cancelOrder(order);
      },
    ],
    ['cancelled with its fulfilment still open', cancelOrder],
  ])('gives a cancelled order its units back once, and the late yes takes none again (%s)', async (_case, byHand) => {
    // Arrange
    const unplaced = await kit.stockIn();
    const stock = { cancelled: unplaced };

    // Act
    const { order } = await acceptedThen(async (moved) => {
      await byHand(moved);
      stock.cancelled = await kit.stockIn();
    });

    // Assert
    expect(stock.cancelled).toEqual(unplaced);
    expect(await kit.stockIn()).toEqual(unplaced);
    const units = (await kit.movementsOf(order)).filter(({ type }) => type === 'SALE' || type === 'CANCELLATION');
    expect(units).toEqual([
      { type: 'SALE', quantity: -1 },
      { type: 'CANCELLATION', quantity: 1 },
    ]);
  });

  it('is dispatched with its number when it was marked delivered', async () => {
    // Act
    const { order, parcel, trackingNumber } = await acceptedThen((moved) =>
      moveFulfilment(moved, 'Shipped', 'Delivered'),
    );

    // Assert
    expect(parcel).toMatchObject({ state: 'dispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingNumber });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it('tells nobody of an order that Vendure left Confirmed when its open fulfilment was marked delivered', async () => {
    // Act
    const { order, parcel, trackingNumber } = await acceptedThen((moved) => moveFulfilment(moved, 'Delivered'));

    // Assert
    expect(parcel).toMatchObject({ state: 'dispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', trackingNumber });
    expect(await kit.eventsOf(order)).toEqual([]);
  });

  it('ships on a new fulfilment when only the first one was cancelled', async () => {
    // Act
    const { order, parcel } = await acceptedThen((moved) => moveFulfilment(moved, 'Cancelled'));

    // Assert
    const [cancelled, shipped] = await kit.fulfilmentsOf(order);
    expect([cancelled, shipped]).toMatchObject([{ state: 'Cancelled' }, { state: 'Shipped' }]);
    expect(parcel).toMatchObject({ state: 'dispatched', fulfilmentId: shipped?.id });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it('ends a refused parcel whose order was marked delivered, and leaves that order alone', async () => {
    // Arrange
    const { order, parcelId } = await aParcel('neither', async (input, make) => {
      await moveFulfilment(order, 'Shipped', 'Delivered');
      return refusing('carrierRejected')(input, make);
    });

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierRejected' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered' });
  });
});

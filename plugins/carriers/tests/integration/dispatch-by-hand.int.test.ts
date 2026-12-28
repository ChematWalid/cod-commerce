import { describe, expect, it } from 'vitest';
import { refusing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { byHandKit } from './dispatch-by-hand-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from './dispatch-kit';

const suite = dispatchSuite(983);
const kit = dispatchKit(suite);
const { aParcel, moveFulfilment, cancelOrder, acceptedThen } = byHandKit(suite, kit);

/** What the carrier took is at the carrier, whatever an admin did to the order meanwhile. */
describe('an order moved by hand while the carrier takes its parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  const cancelFulfilmentThenOrder = async (order: ConfirmedOrder): Promise<void> => {
    await moveFulfilment(order, 'Cancelled');
    await cancelOrder(order);
  };

  it('is dispatched with its number, stays Cancelled and tells nobody it left', async () => {
    const { order, parcel, trackingNumber } = await acceptedThen(cancelFulfilmentThenOrder);

    expect(parcel).toMatchObject({ state: 'dispatched', trackingNumber: expect.stringMatching(/^T-/) as string });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Cancelled', trackingNumber });
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
    expect(await kit.eventsOf(order)).toEqual([]);
  });

  it('gives a cancelled order its units back once, and the late yes takes none again', async () => {
    // Arrange
    const unplaced = await kit.stockIn();
    const stock = { cancelled: unplaced };

    // Act
    const { order } = await acceptedThen(async (moved) => {
      await cancelFulfilmentThenOrder(moved);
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

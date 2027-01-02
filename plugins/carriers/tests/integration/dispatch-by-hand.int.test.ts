import { describe, expect, it } from 'vitest';
import { refusing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { byHandKit } from './dispatch-by-hand-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from './dispatch-kit';

const suite = dispatchSuite(983);
const kit = dispatchKit(suite);
const { aParcel, moveFulfilment, acceptedThen } = byHandKit(suite, kit);

/** What the carrier took is at the carrier, whatever an admin did to the order meanwhile. */
describe('an order moved by hand while the carrier takes its parcel', { timeout: TEST_TIMEOUT_MS }, () => {
  const refusedCancel = (order: ConfirmedOrder): Promise<void> =>
    expect(moveFulfilment(order, 'Cancelled')).rejects.toThrow('order-ops.parcel-live');

  it('keeps its fulfilment, before the carrier answers and after, and ships on it', async () => {
    const { order, parcel, trackingNumber } = await acceptedThen(refusedCancel);
    await refusedCancel(order);

    const [shipped, ...others] = await kit.fulfilmentsOf(order);
    expect([shipped, others]).toMatchObject([{ state: 'Shipped' }, []]);
    expect(parcel).toMatchObject({ state: 'dispatched', fulfilmentId: shipped?.id });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingNumber });
    expect(await kit.eventsOf(order)).toHaveLength(1);
    expect((await kit.movementsOf(order)).filter(({ type }) => type === 'CANCELLATION')).toEqual([]);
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

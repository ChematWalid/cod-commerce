import { isGraphQlErrorResult, OrderService, TransactionalConnection } from '@vendure/core';
import { expect, vi } from 'vitest';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ParcelSettlement } from '../../application/parcel-settlement';
import type { ConfirmedOrder, dispatchKit } from './dispatch-kit';
import { parcelsOf } from './dispatch-parcels';

/** Orders an admin moves on Vendure's own screens while the carrier takes their parcel. */
export function byHandKit(suite: IntakeSuite, kit: ReturnType<typeof dispatchKit>) {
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
    const result = await suite.app
      .get(TransactionalConnection)
      .withTransaction(await adminContext(), (tx) => suite.app.get(OrderService).cancelOrder(tx, { orderId }));
    if (isGraphQlErrorResult(result)) throw new Error(JSON.stringify(result));
  }

  /** Runs the job of a parcel the carrier takes while an admin does `byHand`, before we can ship its order. */
  async function acceptedThen(
    byHand: (order: ConfirmedOrder) => Promise<void>,
    kind: Parameters<typeof aParcel>[0] = 'finds',
  ) {
    const { order, parcelId, atCarrier } = await aParcel(kind);
    const settlement = suite.app.get(ParcelSettlement);
    const ship = settlement.ship.bind(settlement);
    vi.spyOn(settlement, 'ship').mockImplementationOnce(async (...args) => {
      await byHand(order);
      return ship(...args);
    });
    await kit.run(parcelId);
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    const parcel = await kit.rowOf(parcelId);
    return { order, parcelId, parcel, trackingNumber: parcel['trackingNumber'] };
  }

  return { aParcel, moveFulfilment, cancelOrder, acceptedThen };
}

import type { FulfillmentTransitionData, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { FulfilmentOrigin } from '../../domain/ports/fulfilment-places.port';
import { RegisteredFulfilmentPlaces } from '../../infrastructure/fulfilment-places.registry';
import { FulfilmentPlacing } from '../../infrastructure/vendure/fulfilment-placing';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';
import { withOrderOpsAction } from '../../infrastructure/vendure/order-ops-action.context';

const ORDER_WITHOUT_A_STORE = 43;
const moved = (orderId = 42) =>
  ({
    ctx: {} as RequestContext,
    fulfillment: { id: 5 },
    orders: [{ id: orderId }],
  }) as FulfillmentTransitionData;

function placingInto(registered = true) {
  const taken: [string, string, string, FulfilmentOrigin][] = [];
  const stores = {
    storeOf: (_ctx: unknown, { id }: { id: number }) =>
      Promise.resolve(id === ORDER_WITHOUT_A_STORE ? null : { scope: { businessId: '7', storeId: '70' } }),
  };
  const places = new RegisteredFulfilmentPlaces();
  if (registered) {
    places.register({
      isShortAt: () => Promise.resolve(true),
      take: ({ scope, storeId }, fulfilmentId, origin) => {
        taken.push([scope.businessId, storeId, fulfilmentId, origin]);
        return Promise.resolve();
      },
      changeOrigin: () => Promise.reject(new Error('a stock move changes no origin')),
    });
  }
  return { places, taken, placing: new FulfilmentPlacing(stores as unknown as OrderMoveRecorder, places) };
}

describe('placing the units of a fulfilment', () => {
  const origin = { originId: '9', isAtCarrier: true };

  it('hands over the origin the dispatch named for this order', async () => {
    const { placing, taken } = placingInto();

    await withOrderOpsAction({ orderId: '42', actorKind: 'system', origin }, () =>
      placing.placeFor('Pending', moved()),
    );

    expect(taken).toEqual([['7', '70', '5', origin]]);
  });

  it.each(['Pending', 'Cancelled'])('names no origin for a move nobody named one for: %s', async (to) => {
    const { placing, taken } = placingInto();

    await withOrderOpsAction({ orderId: '41', actorKind: 'system', origin }, () => placing.placeFor(to, moved()));

    expect(taken).toEqual([['7', '70', '5', { originId: null, isAtCarrier: false }]]);
  });

  it('places nothing when no stock moves, or for an order no store owns', async () => {
    const { placing, taken } = placingInto();

    await placing.placeFor('Shipped', moved());
    await placing.placeFor('Pending', moved(ORDER_WITHOUT_A_STORE));

    expect(taken).toEqual([]);
  });

  it('is short nowhere and places nothing until a warehouse registers, and only one may', async () => {
    const { places, placing } = placingInto(false);
    const goods = { ...origin, units: new Map([['20', 1]]), fulfilmentId: null };

    await placing.placeFor('Pending', moved());

    expect(await places.isShortAt({ scope: { businessId: '7' as never }, storeId: '70' }, goods)).toBe(false);
    const { places: taken } = placingInto();
    expect(() => {
      taken.register(places);
    }).toThrow('already registered');
  });
});

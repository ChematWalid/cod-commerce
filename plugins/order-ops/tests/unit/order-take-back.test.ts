import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { VendureOrderDispatch } from '../../infrastructure/vendure/order-dispatch.adapter';

const scope = { businessId: toBusinessId('1') };
const move = { codOrderId: '1001', storeId: '1', fulfilmentId: '5', actor: { actorKind: 'carrier' as const } };

interface World {
  readonly state: string;
  readonly fulfilments: { id: number; state: string; quantity: number }[];
}

function dispatchOver({ state, fulfilments }: World) {
  const order = { id: 42, state, lines: [{ id: 7, quantity: 2 }] };
  const moves: string[] = [];
  const cancelledPayments: number[] = [];
  const query = { select: () => query, setLock: () => query, where: () => query, getOne: () => Promise.resolve(null) };
  const connection = {
    getRepository: () => ({
      createQueryBuilder: () => query,
      update: ({ id }: { id: number }, change: { state: string }) => {
        const found = fulfilments.find((fulfilment) => fulfilment.id === id);
        if (found?.state === 'Delivered') Object.assign(found, change);
        return Promise.resolve();
      },
    }),
  };
  const dispatch = new VendureOrderDispatch(
    { findById: () => Promise.resolve({ orderId: '42' }) } as never,
    { onStore: () => Promise.resolve({}) } as never,
    {
      findOne: () => Promise.resolve({ ...order }),
      getOrderFulfillments: () => Promise.resolve(fulfilments),
      transitionToState: (_ctx: unknown, _id: string, to: string) => {
        moves.push(to);
        order.state = to;
        return Promise.resolve(order);
      },
      getOrderPayments: () => Promise.resolve([{ id: 3, state: 'Authorized' }]),
    } as never,
    {
      getFulfillmentLines: (_ctx: unknown, id: number) =>
        Promise.resolve(
          fulfilments.filter((one) => one.id === id).map(({ quantity }) => ({ orderLineId: 7, quantity })),
        ),
    } as never,
    {} as never,
    connection as never,
    {
      cancelPayment: (_ctx: unknown, id: number) => {
        cancelledPayments.push(id);
        return Promise.resolve({});
      },
    } as never,
  );
  return { dispatch, moves, fulfilments, cancelledPayments };
}

describe('taking back the order of a parcel that came back', () => {
  it('returns a shipped order and cancels its payment', async () => {
    const { dispatch, moves, cancelledPayments } = dispatchOver({
      state: 'Shipped',
      fulfilments: [{ id: 5, state: 'Shipped', quantity: 2 }],
    });

    expect(await dispatch.takeBack(scope, move)).toBe('moved');
    expect([moves, cancelledPayments]).toEqual([['Returned'], [3]]);
  });

  it('returns an order left Confirmed whose fulfilment was marked delivered by hand', async () => {
    const { dispatch, moves, fulfilments, cancelledPayments } = dispatchOver({
      state: 'Confirmed',
      fulfilments: [{ id: 5, state: 'Delivered', quantity: 2 }],
    });

    expect(await dispatch.takeBack(scope, move)).toBe('moved');
    expect(moves).toEqual(['Shipped', 'Returned']);
    expect(fulfilments).toMatchObject([{ state: 'Shipped' }]);
    expect(cancelledPayments).toEqual([3]);
  });

  it.each([
    ['nothing was opened', []],
    ['only part of its units left', [{ id: 5, state: 'Delivered', quantity: 1 }]],
    ['its fulfilment has not left', [{ id: 5, state: 'Pending', quantity: 2 }]],
  ])('leaves a Confirmed order alone when %s', async (_case, fulfilments) => {
    const { dispatch, moves, cancelledPayments } = dispatchOver({ state: 'Confirmed', fulfilments });

    expect(await dispatch.takeBack(scope, move)).toBe('left');
    expect([moves, cancelledPayments]).toEqual([[], []]);
  });
});

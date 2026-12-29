import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { OrderCash } from '../../infrastructure/vendure/order-cash';
import { currentOrderOpsAction } from '../../infrastructure/vendure/order-ops-action.context';
import { VendureOrderDispatch } from '../../infrastructure/vendure/order-dispatch.adapter';

const scope = { businessId: toBusinessId('1') };
const move = { codOrderId: '1001', storeId: '1', fulfilmentId: '5', actor: { actorKind: 'carrier' as const } };

interface KnownPayment {
  readonly id: number;
  readonly state: string;
  readonly amount: number;
  readonly createdAt: Date;
}

interface World {
  readonly state: string;
  readonly payments?: readonly KnownPayment[];
  readonly fulfilments: { id: number; state: string; quantity: number }[];
}

const AUTHORIZED: KnownPayment = { id: 3, state: 'Authorized', amount: 4500, createdAt: new Date('2026-12-20') };

function dispatchOver({ state, fulfilments, payments = [AUTHORIZED] }: World) {
  const order = { id: 42, state, lines: [{ id: 7, quantity: 2 }] };
  const moves: string[] = [];
  const cancelledPayments: number[] = [];
  const authorised: number[] = [];
  const reopening: unknown[] = [];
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
  const orders = {
    findOne: () => Promise.resolve({ ...order }),
    getOrderFulfillments: () => Promise.resolve(fulfilments),
    transitionToState: (_ctx: unknown, _id: string, to: string) => {
      moves.push(to);
      reopening.push(currentOrderOpsAction('42').reopensEnded);
      order.state = to;
      return Promise.resolve(order);
    },
    getOrderPayments: () => Promise.resolve(payments),
  };
  const cash = new OrderCash(
    orders as never,
    {
      cancelPayment: (_ctx: unknown, id: number) => {
        cancelledPayments.push(id);
        return Promise.resolve({});
      },
    } as never,
    {
      authorise: (_ctx: unknown, _order: unknown, amount: number) => {
        authorised.push(amount);
        return Promise.resolve();
      },
    } as never,
  );
  const dispatch = new VendureOrderDispatch(
    { findById: () => Promise.resolve({ orderId: '42' }) } as never,
    { onStore: () => Promise.resolve({}) } as never,
    orders as never,
    {
      getFulfillmentLines: (_ctx: unknown, id: number) =>
        Promise.resolve(
          fulfilments.filter((one) => one.id === id).map(({ quantity }) => ({ orderLineId: 7, quantity })),
        ),
    } as never,
    {} as never,
    connection as never,
    cash,
    {} as never,
  );
  return { dispatch, moves, fulfilments, cancelledPayments, authorised, reopening };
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

  it('leaves a shipped order that lost its shipment, instead of failing', async () => {
    const { dispatch, moves } = dispatchOver({
      state: 'Shipped',
      fulfilments: [{ id: 5, state: 'Cancelled', quantity: 2 }],
    });

    expect(await dispatch.takeBack(scope, move)).toBe('left');
    expect(moves).toEqual([]);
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

describe('taking an order back to Shipped when the end of its parcel was wrong', () => {
  const at = (day: string) => new Date(`2026-12-${day}`);
  const settled = { id: 4, state: 'Settled', amount: 3900, createdAt: at('24') };
  const cancelled = { id: 4, state: 'Cancelled', amount: 3900, createdAt: at('24') };
  const earlier = { id: 3, state: 'Cancelled', amount: 4500, createdAt: at('20') };

  it.each([
    ['Delivered', 'Delivered', settled, [4]],
    ['Returned', 'Shipped', cancelled, []],
  ])('ships a %s order again and expects its last amount as a new payment', async (state, was, payment, undone) => {
    const { dispatch, moves, fulfilments, cancelledPayments, authorised, reopening } = dispatchOver({
      state,
      fulfilments: [{ id: 5, state: was, quantity: 2 }],
      payments: [payment, earlier],
    });

    expect(await dispatch.reopenEnded(scope, move)).toBe('moved');

    expect(moves).toEqual(['Shipped']);
    expect(reopening).toEqual([true]);
    expect(fulfilments).toMatchObject([{ state: 'Shipped' }]);
    expect([cancelledPayments, authorised]).toEqual([undone, [3900]]);
  });

  it('makes no second payment beside one still expected', async () => {
    const { dispatch, authorised } = dispatchOver({
      state: 'Delivered',
      fulfilments: [{ id: 5, state: 'Delivered', quantity: 2 }],
    });

    await dispatch.reopenEnded(scope, move);

    expect(authorised).toEqual([]);
  });

  it.each([
    ['Cancelled', [{ id: 5, state: 'Shipped', quantity: 2 }]],
    ['Confirmed', [{ id: 5, state: 'Delivered', quantity: 2 }]],
    ['Shipped', [{ id: 5, state: 'Shipped', quantity: 2 }]],
    ['Returned', [{ id: 5, state: 'Cancelled', quantity: 2 }]],
  ])('leaves a %s order as it is when it cannot ship again, its payment too', async (state, fulfilments) => {
    const { dispatch, moves, cancelledPayments, authorised } = dispatchOver({
      state,
      fulfilments,
      payments: [settled],
    });

    expect(await dispatch.reopenEnded(scope, move)).toBe('left');

    expect([moves, cancelledPayments, authorised]).toEqual([[], [], []]);
  });
});

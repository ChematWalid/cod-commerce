import type { CodOrderReader } from '@cod/plugin-order-intake';
import type { GoodsPlace } from '@cod/shared';
import { type FulfillmentTransitionData, Logger, Order, type TransactionalConnection } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';
import { RegisteredLiveParcels } from '../../infrastructure/live-parcel.registry';
import { FulfilmentCancelGuard } from '../../infrastructure/vendure/fulfilment-cancel-guard';
import type { OrderMoveRecorder } from '../../infrastructure/vendure/order-move-recorder';

const aMove = {
  ctx: {},
  fulfillment: { id: 5, state: 'Shipped' },
  orders: [{ id: 42 }],
} as unknown as FulfillmentTransitionData;

interface World {
  readonly place?: GoodsPlace;
  readonly isListed?: boolean;
  readonly isOfAStore?: boolean;
  readonly hasLiveParcel?: boolean;
  readonly heldByDoubt?: string;
  readonly hasCarriers?: boolean;
  readonly stateNow?: string;
}

function guardOver({
  place = 'away',
  isListed = true,
  isOfAStore = true,
  hasLiveParcel = false,
  heldByDoubt,
  hasCarriers = true,
  stateNow = 'Shipped',
}: World) {
  const steps: string[] = [];
  const query = {
    select: () => query,
    setLock: () => query,
    where: () => query,
    getOne: () => Promise.resolve(steps.push('order row')),
  };
  const fulfilments = { findOne: () => Promise.resolve((steps.push('fulfilment'), { state: stateNow })) };
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) =>
      entity === Order ? { createQueryBuilder: () => query } : fulfilments,
  };
  const orders = { storeOf: () => Promise.resolve(isOfAStore ? { scope: { businessId: '7', storeId: '5' } } : null) };
  const reader = {
    idOfOrder: () => Promise.resolve(isListed ? '900' : null),
    goodsPlaceOf: ({ businessId }: { businessId: unknown }, orderId: string) => {
      steps.push(`goods of ${orderId} in ${String(businessId)}`);
      return Promise.resolve(place);
    },
  };
  const parcels = new RegisteredLiveParcels();
  if (hasCarriers) {
    parcels.register(
      {
        hasLive: ({ businessId }, codOrderId) => {
          steps.push(`parcel of ${codOrderId} in ${String(businessId)}`);
          return Promise.resolve(hasLiveParcel);
        },
        hasInDoubt: () => Promise.resolve(false),
        hasUnsettled: () => Promise.resolve(false),
        mayHaveLeftWith: (_scope, _codOrderId, fulfilmentId) => Promise.resolve(fulfilmentId === heldByDoubt),
      },
      ANSWERS_NOTHING,
    );
  }
  const guard = new FulfilmentCancelGuard(
    connection as unknown as TransactionalConnection,
    orders as unknown as OrderMoveRecorder,
    reader as unknown as CodOrderReader,
    parcels,
  );
  return { guard, steps };
}

const ANSWERS_NOTHING = { lock: () => Promise.resolve(), settle: () => Promise.resolve(null) };
const { GOODS_ARRIVED, PARCEL_IN_DOUBT, PARCEL_LIVE, SHIPMENT_CHANGED } = ORDER_OPS_ERROR_CODES;

describe('cancelling a fulfilment', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    vi.spyOn(Logger, 'warn').mockImplementation((line) => lines.push(line));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<[string, World, string]>([
    ['the goods are back', { place: 'back' }, GOODS_ARRIVED],
    [
      'the goods are delivered, though their parcel still counts as sent',
      { place: 'delivered', hasLiveParcel: true },
      GOODS_ARRIVED,
    ],
    ['a live parcel carries it', { hasLiveParcel: true }, PARCEL_LIVE],
    ['another cancel of it was first', { stateNow: 'Cancelled' }, SHIPMENT_CHANGED],
  ])('is refused when %s, and says so by ids only', async (_case, world, code) => {
    const { guard } = guardOver(world);

    expect(await guard.refusalOf('Cancelled', aMove)).toBe(code);

    const ids = { businessId: '7', orderId: '42', fulfilmentId: '5' };
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      { event: 'order_ops.fulfilment_cancel_refused', code, ...ids },
    ]);
  });

  it.each([
    ['Pending', '5', PARCEL_IN_DOUBT],
    ['Pending', '4', undefined],
    ['Shipped', '5', undefined],
  ])('answers a %s one, while a parcel that may be at the carrier names %s, with %s', async (state, named, code) => {
    const { guard } = guardOver({ heldByDoubt: named, stateNow: state });
    const move = { ...aMove, fulfillment: { id: 5, state } } as unknown as FulfillmentTransitionData;

    expect(await guard.refusalOf('Cancelled', move)).toBe(code);
  });

  it("asks everything in the order's own business, only once it holds the order row", async () => {
    const { guard, steps } = guardOver({});

    expect(await guard.refusalOf('Cancelled', aMove)).toBeUndefined();

    expect(steps).toEqual(['order row', 'fulfilment', 'goods of 42 in 7', 'parcel of 900 in 7']);
    expect(lines).toEqual([]);
  });

  it.each<[string, World]>([
    ['of no store', { isOfAStore: false, place: 'back', hasLiveParcel: true }],
    ["not in the store's list yet", { isListed: false, hasLiveParcel: true }],
    ['on a server without carriers', { hasCarriers: false }],
  ])('goes through for an order %s', async (_case, world) => {
    expect(await guardOver(world).guard.refusalOf('Cancelled', aMove)).toBeUndefined();
  });

  it.each(['Pending', 'Shipped', 'Delivered'])('takes no lock for a move to %s', async (to) => {
    const { guard, steps } = guardOver({ place: 'back', hasLiveParcel: true });

    expect(await guard.refusalOf(to, aMove)).toBeUndefined();
    expect(steps).toEqual([]);
  });

  it.each([
    [GOODS_ARRIVED, 'goods-arrived', [/return/], [/إرجاع/]],
    [PARCEL_LIVE, 'parcel-live', [/[Ww]ait/, /[Uu]ndispatch/, /return/], [/انتظر/, /إلغاء الإرسال/, /إرجاع/]],
    [PARCEL_IN_DOUBT, 'parcel-in-doubt', [/[Aa]nswer/, /order page/], [/أجب/, /صفحة الطلب/]],
    [SHIPMENT_CHANGED, 'shipment-changed', [/[Rr]eload/], [/تحميل/]],
  ] as const)('is refused with %s in words that say what to do, in both languages', (code, key, english, arabic) => {
    expect(code).toBe(`order-ops.${key}`);
    for (const words of english) expect(en['order-ops'][key]).toMatch(words);
    for (const words of arabic) expect(ar['order-ops'][key]).toMatch(words);
  });
});

describe('the lookup of live parcels', () => {
  it('is registered once', () => {
    const parcels = new RegisteredLiveParcels();
    const yes = () => Promise.resolve(true);
    const lookup = { hasLive: yes, hasInDoubt: yes, hasUnsettled: yes, mayHaveLeftWith: yes };
    parcels.register(lookup, ANSWERS_NOTHING);

    expect(() => {
      parcels.register(lookup, ANSWERS_NOTHING);
    }).toThrow('already registered');
  });
});

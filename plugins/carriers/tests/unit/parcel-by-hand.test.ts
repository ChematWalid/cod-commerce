import { ORDER_CARRIER_ERROR_CODES as C, settleDoubtRequestSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { BY_HAND, DELETED, FOUND_ROW, type Given, HAS_IT, ORDER_ID, serviceOf } from './settle-doubt-world';
import { NOW, SENT } from './settlement-world';

describe('a member deals by hand with a found parcel no order can follow', () => {
  it('ends it for good, and keeps what was said of the goods', async () => {
    const { service, settle, rows, ended, byHand } = serviceOf({ ...DELETED, row: { ...FOUND_ROW, sentOrder: SENT } });

    const settled = await settle({ ...BY_HAND, note: '  Given back by the driver ' });

    expect(settled).toEqual({ outcome: 'handledByHand', shortItems: [], ownOrder: null });
    expect(rows.get('5')).toMatchObject({ state: 'failed', foundNumber: 'T-1', handledAt: NOW, sentOrder: null });
    expect([ended, byHand]).toEqual([
      ['handled_by_hand'],
      [{ ...BY_HAND, note: 'Given back by the driver', atLastCount: [] }],
    ]);
    expect(await service.doubts(null, ORDER_ID)).toEqual([]);
  });

  it('takes its units off the shelf once, by the member, and only when they did not come back', async () => {
    const lost = serviceOf({ ...DELETED, row: FOUND_ROW });
    const back = serviceOf({ ...DELETED, row: FOUND_ROW });

    await lost.settle(BY_HAND);
    await back.settle({ ...BY_HAND, areGoodsBack: true });

    const units = { parcelId: '5', storeId: '11', codOrderId: ORDER_ID, fulfilmentId: '70', otherParcelIds: [] };
    expect([lost.gone, back.gone]).toEqual([[{ ...units, originId: 'origin of 5', actorId: 3 }], []]);
    expect([lost.steps, back.steps]).toEqual(Array(2).fill([`lock exchanged by ${ORDER_ID}`, 'lock']));
  });

  it('tells the second member it was dealt with, whatever they say of the goods', async () => {
    const { settle, byHand } = serviceOf({ ...DELETED, row: FOUND_ROW });
    await settle(BY_HAND);

    for (const late of [BY_HAND, { ...BY_HAND, areGoodsBack: true }, HAS_IT]) {
      await expect(settle(late)).rejects.toMatchObject({ code: C.PARCEL_ANSWERED, answer: 'handledByHand' });
    }
    expect(byHand).toHaveLength(1);
  });

  it.each<[string, Given]>([
    ['nobody found yet', DELETED],
    ['the order can follow', { row: FOUND_ROW }],
    ['one can be made for', { row: FOUND_ROW, stillHeld: false, sent: SENT }],
    [
      'found beside one that is leaving',
      { ...DELETED, row: FOUND_ROW, parcels: [{ id: '6', reference: 'r2', state: 'dispatching' }] },
    ],
  ])('not with a parcel %s', async (_name, given) => {
    const { settle, patches, answered, ended } = serviceOf(given);

    await expect(settle(BY_HAND)).rejects.toMatchObject({ code: C.PARCEL_NOT_BY_HAND });

    expect([patches, answered, ended]).toEqual([[], [], []]);
  });

  const COUNTED = { variantId: '42', name: 'Shirt', countedAt: '2026-12-21T08:00:00.000Z' } as const;
  const CAME_BACK = { ...BY_HAND, areGoodsBack: true } as const;
  const saidOf = (wasBack: boolean) => [{ variantId: COUNTED.variantId, countedAt: COUNTED.countedAt, wasBack }];

  it('asks about a product counted since, writes nothing without the answer, and keeps the answer', async () => {
    const world = serviceOf({ ...DELETED, row: FOUND_ROW, countedSince: [COUNTED] });
    const [view] = await world.service.doubts(null, ORDER_ID);

    await expect(world.settle(CAME_BACK)).rejects.toMatchObject({
      code: C.PARCEL_COUNTED_SINCE,
      countedSince: [COUNTED],
    });
    expect([view?.countedSince, world.patches, world.byHand]).toEqual([[COUNTED], [], []]);

    await world.settle({ ...CAME_BACK, wereBackAtCount: saidOf(false) });
    expect(world.back).toMatchObject([{ parcelId: '5', actorId: 3, wereBackAtCount: saidOf(false) }]);
    expect(world.byHand).toMatchObject([{ atLastCount: [{ name: 'Shirt', wasBack: false }] }]);
  });

  it('needs no such answer when the goods did not come back, and refuses one', async () => {
    const world = serviceOf({ ...DELETED, row: FOUND_ROW, countedSince: [COUNTED] });
    const request = { parcelId: '5', ...BY_HAND, wereBackAtCount: saidOf(true) };

    await world.settle(BY_HAND);

    expect(world.byHand).toMatchObject([{ areGoodsBack: false, atLastCount: [] }]);
    expect(settleDoubtRequestSchema.safeParse(request).success).toBe(false);
  });

  it('never without saying whether the goods came back', () => {
    const request = { parcelId: '5', answer: 'handledByHand' };

    expect(settleDoubtRequestSchema.safeParse(request).success).toBe(false);
  });
});

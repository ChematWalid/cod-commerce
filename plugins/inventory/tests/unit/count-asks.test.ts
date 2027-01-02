import { type AdjustStockBody, INVENTORY_ERROR_CODES as C, toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CountQuestions } from '../../application/count-questions.service';
import type { UnitsFor } from '../../domain/locations/placed-units';
import type { OpenShipment } from '../../domain/open-shipment';
import { openShipment } from '../fakes/open-shipments';
import { CALLER, StockWorld } from '../fakes/stock-world';

const V = '42';
const inDoubt = (more: Partial<OpenShipment> = {}) => openShipment({ isInDoubt: true, ...more });
const said = (isCounted: boolean, ...ids: readonly string[]) =>
  (ids.length === 0 ? ['81'] : ids).map((shipmentId) => ({ shipmentId, isCounted }));

describe('a count beside a parcel nobody confirmed (6d-1)', () => {
  let world: StockWorld;
  let itemId: string;
  const count = (delta: number, more: Partial<AdjustStockBody> = {}) =>
    world.adjust(itemId, { delta, reason: 'stock_count', ...more });
  const onHand = () => world.shelf.get(V)?.onHand;

  beforeEach(async () => {
    world = new StockWorld();
    world.variant(V);
    await world.add({ variantId: V, quantity: 8 });
    itemId = world.itemOf(V).id;
    world.movements.length = 0;
    world.counted.length = 0;
  });

  it.each([
    { title: '10 with the box', delta: 2, isCounted: true, line: ['none', 0], books: 8 },
    { title: '8 without it', delta: 0, isCounted: false, line: ['none', 0], books: 8 },
    { title: '9 with the box, one is missing', delta: 1, isCounted: true, line: ['out', 1], books: 7 },
    { title: '11 with the box, one too many', delta: 3, isCounted: true, line: ['in', 1], books: 9 },
    { title: '7 without it', delta: -1, isCounted: false, line: ['out', 1], books: 7 },
  ])('books the shelf without the box: $title', async ({ delta, isCounted, line, books }) => {
    world.openShipments.push(inDoubt());

    await count(delta, { shipments: said(isCounted) });

    expect(onHand()).toBe(books);
    expect(world.told()).toEqual([['stock_count', 'shelf', ...line]]);
    expect(world.movements[0]?.countedShipments).toEqual([{ codOrderId: '70', units: 2, isCounted }]);
    expect(world.counted).toEqual(['42 at 5']);
  });

  it('asks for a correction too, which then may change nothing', async () => {
    world.openShipments.push(inDoubt());

    await count(2, { reason: 'correction', shipments: said(true) });

    expect(world.told()).toEqual([['correction', 'shelf', 'none', 0]]);
  });

  it('takes off every box that was counted, each once', async () => {
    world.openShipments.push(inDoubt(), inDoubt({ fulfilmentId: '82', codOrderId: '71', units: 3 }));

    await count(3, { shipments: [...said(false, '81'), ...said(true, '82')] });

    expect(onHand()).toBe(8);
  });

  it.each([
    ['no answer', {}],
    ['an answer for another box only', { shipments: said(true, '82') }],
  ])('is refused with %s, and nothing is written', async (_case, more) => {
    world.openShipments.push(inDoubt(), inDoubt({ fulfilmentId: '82', codOrderId: '71' }));

    await expect(count(2, more)).rejects.toMatchObject({ code: C.COUNT_UNANSWERED });

    expect([onHand(), world.movements, world.counted]).toEqual([8, [], []]);
  });

  it.each([true, false])('is refused when the answered units are back on the books, counted: %s', async (isCounted) => {
    await expect(count(0, { shipments: said(isCounted) })).rejects.toMatchObject({ code: C.COUNT_CHANGED });

    expect([world.movements, world.counted]).toEqual([[], []]);
  });

  it('still takes the answer for a box that left meanwhile', async () => {
    world.leftMeanwhile.push(openShipment());

    await count(2, { shipments: said(true) });

    expect(onHand()).toBe(8);
  });

  it('is refused when the box holds more than was counted', async () => {
    world.openShipments.push(inDoubt());

    await expect(count(-7, { shipments: said(true) })).rejects.toMatchObject({ code: C.NOT_ENOUGH_ON_SHELF });
  });

  it('asks nothing of reasons that are no count', async () => {
    world.openShipments.push(inDoubt());

    await world.adjust(itemId, { delta: -1, reason: 'theft_or_loss' });

    expect(onHand()).toBe(7);
  });

  it.each([
    ['another location than the one counted', { originId: '8' }, false],
    ['a closed location, which means the default one', { originId: '9' }, true],
    ['a location nobody remembered', { originId: null }, true],
  ])('asks for a parcel from %s only where it stands', async (_case, { originId }, isAsked) => {
    world.depot('8');
    world.depot('9', { isOpen: false });
    world.openShipments.push(inDoubt({ parcel: { originId, packedAt: new Date(0), company: 'Express' } }));

    const counting = count(0);

    if (isAsked) await expect(counting).rejects.toMatchObject({ code: C.COUNT_UNANSWERED });
    else await expect(counting).resolves.toBeUndefined();
  });

  it.each([
    ['an order of no store of the member', { codOrderId: null, orderNumber: null }],
    ['a shipment without a parcel', { parcel: null }],
  ])('names support for %s, since nobody can answer for it', async (_case, more) => {
    world.openShipments.push(openShipment(more));

    await expect(count(0)).rejects.toMatchObject({ code: C.SHIPMENT_UNFINISHED, shipment: { orderNumber: null } });
  });

  it('remembers the count in all a parcel of the counted box was out with, and in no other parcel', async () => {
    const earlier = { fulfilmentId: '80', shelfCounts: { [V]: 0 }, countedInAt: { '43': 4 } };
    const withBox = { fulfilmentId: '81', shelfCounts: { [V]: 0 } };
    const without = { ...withBox, fulfilmentId: '82' };
    const outsOf = { ofBox: [earlier, withBox], leftBefore: [earlier], notCounted: [without] };
    world.parcels.set('5', { codOrderId: '70', outs: outsOf.ofBox });
    world.parcels.set('6', { codOrderId: '70', outs: outsOf.leftBefore });
    world.parcels.set('7', { codOrderId: '71', outs: outsOf.notCounted });
    world.openShipments.push(inDoubt(), inDoubt({ fulfilmentId: '82', codOrderId: '71' }));

    await count(2, { shipments: [...said(true, '81'), ...said(false, '82')] });

    const now = { [V]: world.itemOf(V).shelfCounts };
    const told = [
      { ...earlier, countedInAt: { '43': 4, ...now } },
      { ...withBox, countedInAt: now },
    ];
    expect([...world.parcels.values()].map((parcel) => parcel.outs)).toEqual([
      told,
      outsOf.leftBefore,
      outsOf.notCounted,
    ]);
  });
});

describe('what a count asks', () => {
  let world: StockWorld;
  const waiting: UnitsFor[] = [];
  const asked = (
    more: { readonly locationId?: string; readonly seesUnits?: boolean } = {},
    onQuestionsRead: () => unknown = () => undefined,
  ) =>
    new CountQuestions({
      ...world.ports,
      basis: world.basis,
      locations: world.rows.stored,
      awaiting: { ofVariant: () => (onQuestionsRead(), Promise.resolve(waiting)) },
    }).of(CALLER, { itemId: world.itemOf(V).id, seesUnits: true, ...more });

  beforeEach(async () => {
    waiting.length = 0;
    world = new StockWorld();
    world.variant(V);
    await world.add({ variantId: V, quantity: 8 });
  });

  it('is each box with its units, its order for who may see it, and when and for whom it was packed', async () => {
    world.openShipments.push(inDoubt(), inDoubt({ fulfilmentId: '82', codOrderId: '71', orderNumber: '1002' }));
    world.visibleOrderIds.add('70');

    const box = { units: 2, packedAt: '2027-01-01T09:00:00.000Z', company: 'Express' };
    expect(await asked()).toEqual({
      questions: [
        { shipmentId: '81', orderNumber: '1001', ...box },
        { shipmentId: '82', orderNumber: null, ...box },
      ],
      awaitingPickup: 0,
      onHand: 8,
    });
  });

  it('keeps the shelf number from a member who may not see it', async () => {
    expect(await asked({ seesUnits: false })).toEqual({ questions: [], awaitingPickup: 0 });
  });

  it('counts the units awaiting pickup at the location asked for', async () => {
    world.depot('8');
    world.depot('9', { isOpen: false });
    waiting.push({ locationId: '8', units: 4 }, { locationId: '9', units: 2 }, { locationId: null, units: 1 });

    const [main, depot] = [await asked(), await asked({ locationId: toSnowflake('8') })];

    expect([main, depot]).toMatchObject([
      { awaitingPickup: 3, onHand: 8 },
      { awaitingPickup: 4, onHand: 0 },
    ]);
  });

  it('reads the number after the questions, so a doubt that ends in between still has its question', async () => {
    world.openShipments.push(inDoubt());
    const counting = asked({}, () => world.shelf.set(V, { onHand: 10, allocated: 0, isCounted: true }));

    expect(await counting).toMatchObject({ questions: [{ shipmentId: '81' }], onHand: 10 });
  });
});

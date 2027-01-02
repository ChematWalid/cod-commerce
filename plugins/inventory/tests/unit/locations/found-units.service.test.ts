import { describe, expect, it } from 'vitest';
import { FoundUnits } from '../../../application/locations/found-units.service';
import type { ParcelOut } from '../../../domain/locations/parcel-out';
import type { BucketCounts, MovementDraft } from '../../../domain/ports/movement-recorder.port';
import type { PlacedMove } from '../../../domain/ports/placed-moves.port';
import { countsAt, wholeCounts } from '../../fakes/bucket-counts';
import { CALLER } from '../../fakes/stock-world';

const MAIN = '5';
const DEPOT = '8';
const moveOf = (units: number, more: Partial<PlacedMove> = {}): PlacedMove => ({
  ...{ movementId: '1', variantId: '42', units, isCounted: true, unitCost: 900, shelfCounts: 1 },
  places: [{ locationId: DEPOT, units }],
  ...more,
});
const outWith = (fulfilmentId: string, count = 0): ParcelOut => ({
  fulfilmentId,
  shelfCounts: { '42': count, '43': count },
});

interface Given {
  readonly outs?: readonly ParcelOut[];
  readonly others?: Readonly<Record<string, readonly ParcelOut[]>>;
  readonly earlier?: readonly PlacedMove[];
  readonly taken?: readonly PlacedMove[];
  readonly counts?: BucketCounts;
  readonly isCountedNow?: boolean;
}

function worldOf({ counts = countsAt({ [DEPOT]: 2 }), isCountedNow = true, others = {}, ...given }: Given) {
  const { outs = [outWith('70')], earlier = [moveOf(2), moveOf(-2)], taken = [moveOf(2)] } = given;
  const journal: MovementDraft[] = [];
  const remembered = new Map(Object.entries({ '5': outs, ...others }));
  const units = new FoundUnits({
    placed: { ofFulfilment: (_store, id) => Promise.resolve(id === '70' ? earlier : taken) },
    origins: {
      lockedOutsOf: (_scope, ids) => Promise.resolve(new Map([...remembered].filter(([id]) => ids.includes(id)))),
      setOuts: (_scope, id, next) => Promise.resolve(void remembered.set(id, next)),
    },
    locks: {
      order: () =>
        Promise.resolve({ names: new Map([['42', 'Shirt']]), lostEndId: null, place: 'away', hasReachedBuyer: false }),
      stock: (_scope, ids) => Promise.resolve(new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    items: { countsOf: (_scope, { variantId }) => Promise.resolve(variantId === '42' ? counts : wholeCounts()) },
    shelf: { variantOf: () => Promise.resolve({ productId: '3', isCounted: isCountedNow }) },
    movements: { record: (_scope, draft) => Promise.resolve(void journal.push(draft)) },
  });
  return { units, journal, remembered };
}

async function keptOf(given: Given, fulfilmentId = '90') {
  const { units, journal } = worldOf(given);
  const ids = { parcelId: '5', storeId: '11', codOrderId: '2001', fulfilmentId, originId: DEPOT };
  const variantIds = await units.keepCounted(CALLER.scope, {
    ...ids,
    otherParcelIds: Object.keys(given.others ?? {}),
  });
  expect(variantIds).toEqual([...new Set(journal.map(({ item }) => item.variantId))]);
  return journal;
}
const unitsOf = async (given: Given, fulfilmentId?: string) =>
  (await keptOf(given, fulfilmentId)).map(({ item, quantity, links }) => [item.variantId, quantity, links.locationId]);

describe('units found at the carrier after they were given back', () => {
  it('go back on the shelf a count left them out of, with the reason and what they cost', async () => {
    expect(await keptOf({})).toEqual([
      {
        ...{ item: { storeId: '11', variantId: '42', name: 'Shirt', sku: 'SKU-42' }, bucket: 'shelf' },
        ...{ direction: 'in', reason: 'found_after_count', quantity: 2, unitCost: 900, actorId: null },
        links: { codOrderId: '2001', locationId: DEPOT },
      },
    ]);
  });

  it.each<[string, Given]>([
    ['nobody counted since', { counts: countsAt({ [DEPOT]: 1 }) }],
    ['only another location was counted', { counts: countsAt({ [MAIN]: 2 }) }],
    ['the product is no longer counted', { isCountedNow: false }],
    ['they never came back to the shelf', { earlier: [moveOf(2)] }],
    ['their dispatch is from before the update, and says nothing of the counts', { outs: [] }],
    ['the units taken now were not counted', { taken: [moveOf(2, { isCounted: false, places: [] })] }],
  ])('stay taken from the shelf when %s', async (_name, given) => {
    expect(await unitsOf(given)).toEqual([]);
  });

  it('go back only for the location that was counted, and first to that one', async () => {
    const places = [1, 1].map((units, index) => ({ locationId: index === 0 ? MAIN : DEPOT, units }));
    const earlier = [moveOf(2), moveOf(-2, { places: places.map((at) => ({ ...at, units: -at.units })) })];

    expect(await unitsOf({ earlier, taken: [moveOf(2, { places })] })).toEqual([['42', 1, DEPOT]]);
  });

  it('are judged for each product of a pack by itself', async () => {
    const other = { variantId: '43' };
    const earlier = [moveOf(2), moveOf(-2), moveOf(1, other), moveOf(-1, other)];

    expect(await unitsOf({ earlier, taken: [moveOf(2), moveOf(1, other)] })).toEqual([['42', 2, DEPOT]]);
  });

  it('go back when the product began to be counted only after they left', async () => {
    const uncounted = { isCounted: false, shelfCounts: 0, places: [] };

    expect(await unitsOf({ earlier: [moveOf(2, uncounted), moveOf(-2, uncounted)] })).toEqual([['42', 2, DEPOT]]);
  });
});

const KEPT = [['42', 2, DEPOT]];
const countedAs = (count: number) => countsAt({ [DEPOT]: count });

describe('units found at the carrier after other parcels left with them', () => {
  const alone = [moveOf(2)];

  it.each([
    ['before the second parcel left', 1, []],
    ['since', 2, KEPT],
  ])('last counted %s', async (_when, count, kept) => {
    const others = { '6': [outWith('70', 1)] };

    expect(await unitsOf({ earlier: alone, others, counts: countedAs(count) })).toEqual(kept);
  });

  it('are judged from when the first of the others left with them', async () => {
    const others = { '6': [outWith('70', 3)], '7': [outWith('70', 1)] };

    expect(await unitsOf({ earlier: alone, others })).toEqual(KEPT);
  });

  it('are judged from when they left themselves, if the other one was out before', async () => {
    const others = { '6': [outWith('70', 1)] };

    expect(await unitsOf({ outs: [outWith('70', 2)], earlier: alone, others })).toEqual([]);
  });

  it('stay taken when the dispatch of the other one says nothing of the counts', async () => {
    expect(await unitsOf({ earlier: alone, others: { '6': [] }, counts: countedAs(9) })).toEqual([]);
  });
});

describe('units taken out again when the second parcel was taken back', () => {
  const given = { outs: [outWith('70'), outWith('71', 3)], others: { '6': [outWith('70', 1)] } };

  it.each([
    ['before the second parcel left', 1, []],
    ['between', 3, KEPT],
    ['after they were taken out again', 4, []],
  ])('last counted %s', async (_when, count, kept) => {
    expect(await unitsOf({ ...given, counts: countedAs(count) }, '71')).toEqual(kept);
  });

  it('are judged again once a third parcel leaves with them', async () => {
    const others = { ...given.others, '7': [outWith('71', 4)] };

    expect(await unitsOf({ ...given, others, counts: countedAs(5) })).toEqual(KEPT);
  });
});

describe('units found after a count that was told they are in its number', () => {
  const told = (fulfilmentId: string, start: number, countedInAt: number): ParcelOut => ({
    ...outWith(fulfilmentId, start),
    countedInAt: { '42': countedInAt },
  });

  it.each<[string, Given, string | undefined, unknown[]]>([
    ['given back since, and not counted again', { outs: [told('70', 0, 2)] }, undefined, []],
    ['given back since, and counted again without them', { outs: [told('70', 0, 1)] }, undefined, KEPT],
    [
      'the box of another parcel that left meanwhile',
      { outs: [told('70', 0, 2)], others: { '6': [told('70', 1, 2)] }, earlier: [moveOf(2)] },
      undefined,
      [],
    ],
    [
      'the box that came back with another parcel',
      { outs: [told('70', 0, 4), told('71', 3, 4)], others: { '6': [outWith('70', 1)] }, counts: countedAs(4) },
      '71',
      [],
    ],
    [
      'the box of a later parcel, while these were gone already',
      { outs: [outWith('70'), outWith('71', 3)], others: { '6': [told('71', 2, 3)] }, counts: countedAs(3) },
      '71',
      KEPT,
    ],
  ])('%s', async (_case, given, fulfilmentId, kept) => {
    expect(await unitsOf(given, fulfilmentId)).toEqual(kept);
  });
});

describe('what a parcel is out with', () => {
  it('is remembered once per fulfilment, with how often each product was counted by then', async () => {
    const { units, remembered } = worldOf({ outs: [], counts: wholeCounts(3) });
    const first = { parcelId: '5', storeId: '11', fulfilmentId: '70' };

    for (const fulfilmentId of ['70', '70', '71']) await units.wentOut(CALLER.scope, { ...first, fulfilmentId });

    expect(remembered.get('5')).toEqual([
      { fulfilmentId: '70', shelfCounts: { '42': 3 } },
      { fulfilmentId: '71', shelfCounts: { '42': 3 } },
    ]);
  });
});

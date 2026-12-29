import { describe, expect, it } from 'vitest';
import {
  changesBetween,
  netPerPlace,
  reroutedIn,
  splitAtOrigin,
  takenBack,
  variantsLackedAt,
} from '../../../domain/locations/placed-units';

const REST = '1';
const DEPOT = '2';
const places = (units: Record<string, number>) => new Map(Object.entries(units));

describe('units placed at locations', () => {
  it('add up per location, one that evens out left out', () => {
    const rows = [
      { locationId: REST, units: 2 },
      { locationId: DEPOT, units: 3 },
      { locationId: REST, units: -2 },
    ];

    expect(netPerPlace(rows)).toEqual(places({ [DEPOT]: 3 }));
  });

  it('change by what each location gains or loses', () => {
    expect(changesBetween(places({ [DEPOT]: 2 }), places({ [REST]: 1, [DEPOT]: 1 }))).toEqual([
      { locationId: DEPOT, units: -1 },
      { locationId: REST, units: 1 },
    ]);
  });

  it.each([
    ['all from the origin that has them', 2, 5, { [DEPOT]: 2 }],
    ['the remainder from the location that holds the rest', 3, 2, { [DEPOT]: 2, [REST]: 1 }],
    ['all from the rest when the origin has none', 2, 0, { [REST]: 2 }],
  ])('leave %s', (_case, units, atOrigin, expected) => {
    expect(splitAtOrigin(units, { originId: DEPOT, atOrigin, restId: REST })).toEqual(places(expected));
  });

  it('leave from the rest whatever it has: it goes below zero before units vanish', () => {
    expect(splitAtOrigin(3, { originId: REST, atOrigin: 0, restId: REST })).toEqual(places({ [REST]: 3 }));
  });

  it('come back to where they were, and to the default when they were nowhere', () => {
    expect(takenBack(3, places({ [DEPOT]: 2, [REST]: 1 }), REST)).toEqual(places({ [DEPOT]: -2, [REST]: -1 }));
    expect(takenBack(1, places({ [DEPOT]: 2 }), REST)).toEqual(places({ [DEPOT]: -1 }));
    expect(takenBack(2, places({}), REST)).toEqual(places({ [REST]: -2 }));
  });

  it('are rerouted when they left from one location and came back to another', () => {
    expect(reroutedIn(places({ [DEPOT]: 2, [REST]: -2 }))).toEqual({ closedId: DEPOT, locationId: REST });
    expect(reroutedIn(places({ [DEPOT]: 2 }))).toBeNull();
    expect(reroutedIn(places({ [REST]: -2 }))).toBeNull();
  });
});

describe('the variants a location lacks', () => {
  const stock = (atDepot: number, atRest: number, isStrict = true) => ({
    atPlace: new Map([['42', places({ [REST]: atRest, [DEPOT]: atDepot })]]),
    strictVariantIds: new Set(isStrict ? ['42'] : []),
  });
  const wants = (units: number) => ({ originId: DEPOT, units: new Map([['42', units]]), held: new Map() });

  it.each([
    ['none when it has the units', stock(2, 0), 2, []],
    ['the ones the store has elsewhere', stock(1, 3), 2, ['42']],
    ['none when the whole store is short, which is said apart', stock(1, 0), 2, []],
    ['none that are not counted, or are sold when out', stock(0, 5, false), 2, []],
  ])('are %s', (_case, there, units, lacked) => {
    expect(variantsLackedAt(there, wants(units))).toEqual(lacked);
  });

  it('are counted with the units the same dispatch holds there already', () => {
    const held = new Map([['42', places({ [DEPOT]: 2 })]]);

    expect(variantsLackedAt(stock(0, 3), { ...wants(2), held })).toEqual([]);
    expect(variantsLackedAt(stock(0, 3), wants(2))).toEqual(['42']);
  });
});

import type { Movement } from '../movement-types';
import {
  negated,
  netPerPlace,
  type PlaceUnits,
  rowsOf,
  type UnitsAtPlace,
  type UnitsFor,
  unitsIn,
} from './placed-units';
import type { StorePlaces } from './store-places';

export interface ShelfPart extends UnitsAtPlace {
  readonly closedLocationId?: string;
}

export function atMost(units: number, places: readonly UnitsAtPlace[]): readonly UnitsAtPlace[] {
  let left = units;
  const firsts: UnitsAtPlace[] = [];
  for (const { locationId, units: there } of places) {
    const part = Math.min(left, Math.max(0, there));
    if (part > 0) firsts.push({ locationId, units: part });
    left -= part;
  }
  return firsts;
}

export function firstOf(units: number, places: readonly UnitsAtPlace[]): readonly UnitsFor[] {
  const firsts = atMost(units, places);
  const left = units - unitsIn(firsts);
  return left > 0 ? [...firsts, { locationId: null, units: left }] : firsts;
}

export interface MovementAt {
  readonly movement: Movement;
  readonly at: Pick<ShelfPart, 'closedLocationId'> & { readonly locationId?: string };
}

export const givenTo = (wanted: readonly UnitsFor[], { openOrDefault }: StorePlaces): readonly ShelfPart[] =>
  wanted.map(({ locationId: wantedId, units }) => {
    const locationId = openOrDefault(wantedId);
    const isRerouted = wantedId !== null && wantedId !== locationId;
    return { locationId, units, ...(isRerouted ? { closedLocationId: wantedId } : {}) };
  });

export const netParts = (given: readonly ShelfPart[], taken: readonly ShelfPart[]): readonly ShelfPart[] =>
  rowsOf(netPerPlace([...given, ...negated(taken)])).map((net) => ({
    ...given.find(({ locationId }) => net.units > 0 && locationId === net.locationId),
    ...net,
  }));

export interface HeldUnits {
  readonly held: PlaceUnits;
  readonly restId: string;
}

export function takenFrom(units: number, from: PlaceUnits, { held, restId }: HeldUnits): readonly ShelfPart[] {
  let left = units;
  const parts: ShelfPart[] = [];
  for (const [locationId, wanted] of from) {
    if (locationId === restId) continue;
    const given = Math.min(left, Math.max(0, wanted), Math.max(0, held.get(locationId) ?? 0));
    if (given > 0) parts.push({ locationId, units: given });
    left -= given;
  }
  return left > 0 ? [...parts, { locationId: restId, units: left }] : parts;
}

type MovedUnits = UnitsFor & Pick<ShelfPart, 'closedLocationId'>;

/** The movement split over the locations its units were at; as it is when none is known. */
export function movementsAt(movement: Movement, parts: readonly MovedUnits[]): readonly MovementAt[] {
  if (movement.quantity === 0 || parts.length === 0) return [{ movement, at: {} }];
  return parts.map(({ units, locationId, ...closed }) => ({
    movement: { ...movement, quantity: units },
    at: locationId === null ? {} : { locationId, ...closed },
  }));
}

export interface UnitsAtPlace {
  readonly locationId: string;
  readonly units: number;
}

export interface UnitsFor {
  readonly locationId: string | null;
  readonly units: number;
}

export type PlaceUnits = ReadonlyMap<string, number>;

export const isPlaced = (row: UnitsFor): row is UnitsAtPlace => row.locationId !== null;

export const unitsIn = (rows: readonly Pick<UnitsFor, 'units'>[]): number =>
  rows.reduce((sum, { units }) => sum + units, 0);

export const negated = <Row extends UnitsFor>(rows: readonly Row[]): readonly Row[] =>
  rows.map((row) => ({ ...row, units: -row.units }));

export function netPerPlace<Id extends string | null>(
  rows: readonly { readonly locationId: Id; readonly units: number }[],
): ReadonlyMap<Id, number> {
  const net = new Map<Id, number>();
  for (const { locationId, units } of rows) net.set(locationId, (net.get(locationId) ?? 0) + units);
  return new Map([...net].filter(([, units]) => units !== 0));
}

export const rowsOf = <Id extends string | null>(
  places: ReadonlyMap<Id, number>,
): readonly { readonly locationId: Id; readonly units: number }[] =>
  [...places].map(([locationId, units]) => ({ locationId, units }));

export function changesBetween(before: PlaceUnits, after: PlaceUnits): readonly UnitsAtPlace[] {
  const locationIds = [...new Set([...before.keys(), ...after.keys()])];
  return locationIds
    .map((locationId) => ({ locationId, units: (after.get(locationId) ?? 0) - (before.get(locationId) ?? 0) }))
    .filter(({ units }) => units !== 0);
}

export interface Origin {
  readonly originId: string;
  readonly atOrigin: number;
  readonly restId: string;
}

export function splitAtOrigin(units: number, { originId, atOrigin, restId }: Origin): PlaceUnits {
  const given = originId === restId ? units : Math.min(units, Math.max(0, atOrigin));
  return netPerPlace([
    { locationId: originId, units: given },
    { locationId: restId, units: units - given },
  ]);
}

export function takenBack(units: number, out: PlaceUnits, defaultId: string): PlaceUnits {
  let left = units;
  const rows: UnitsAtPlace[] = [];
  for (const [locationId, unitsOut] of out) {
    const back = Math.min(left, Math.max(0, unitsOut));
    rows.push({ locationId, units: -back });
    left -= back;
  }
  return netPerPlace([...rows, { locationId: defaultId, units: -left }]);
}

export interface Rerouted {
  readonly closedId: string;
  readonly locationId: string;
}

export function reroutedIn(netOfFulfilment: PlaceUnits): Rerouted | null {
  const stillMissing = rowsOf(netOfFulfilment).find(({ units }) => units > 0);
  const gained = rowsOf(netOfFulfilment).find(({ units }) => units < 0);
  if (stillMissing === undefined || gained === undefined) return null;
  return { closedId: stillMissing.locationId, locationId: gained.locationId };
}

export interface PlacedStock {
  readonly atPlace: ReadonlyMap<string, PlaceUnits>;
  /** The variants that are counted and not sold when out. */
  readonly strictVariantIds: ReadonlySet<string>;
}

export interface UnitsWanted {
  readonly originId: string;
  readonly units: ReadonlyMap<string, number>;
  /** What the dispatch that asks has taken already, per variant and location. */
  readonly held: ReadonlyMap<string, PlaceUnits>;
}

export function variantsLackedAt(stock: PlacedStock, { originId, units, held }: UnitsWanted): readonly string[] {
  return [...units].flatMap(([variantId, wanted]) => {
    if (!stock.strictVariantIds.has(variantId)) return [];
    const places = [stock.atPlace.get(variantId), held.get(variantId)];
    const available = netPerPlace(places.flatMap((place) => rowsOf(place ?? new Map())));
    const inStore = [...available.values()].reduce((sum, quantity) => sum + quantity, 0);
    return wanted > (available.get(originId) ?? 0) && wanted <= inStore ? [variantId] : [];
  });
}

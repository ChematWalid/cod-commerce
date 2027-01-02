import { FoundUnits } from '../../application/locations/found-units.service';
import { UnitsBack } from '../../application/locations/units-back.service';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { BucketCounts, MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { PlacedMove } from '../../domain/ports/placed-moves.port';
import { countsAt, wholeCounts } from './bucket-counts';
import { MAIN_LOCATION } from './location-rows';
import { LocationWorld } from './location-world';

export const MAIN = MAIN_LOCATION.id;
export const DEPOT = '8';
const STARTED_AT = new Date('2026-12-01T08:00:00.000Z');
export const COUNTED_AT = new Date('2026-12-25T08:00:00.000Z');
export const COUNTED_LATER_AT = new Date('2026-12-26T08:00:00.000Z');
export const moveOf = (units: number, more: Partial<PlacedMove> = {}): PlacedMove => ({
  ...{ movementId: '1', variantId: '42', units, isCounted: true, unitCost: 900, shelfCounts: 1 },
  places: [{ locationId: DEPOT, units }],
  ...more,
});
export const outWith = (fulfilmentId: string, count = 0): ParcelOut => ({
  fulfilmentId,
  shelfCounts: { '42': count, '43': count },
});

export interface Given {
  readonly outs?: readonly ParcelOut[];
  readonly others?: Readonly<Record<string, readonly ParcelOut[]>>;
  readonly earlier?: readonly PlacedMove[];
  readonly taken?: readonly PlacedMove[];
  readonly counts?: BucketCounts;
  readonly isCountedNow?: boolean;
  readonly isDepotOpen?: boolean;
  readonly atDepot?: number;
  readonly deleted?: readonly string[];
}

export function foundUnitsWorld({
  counts = countsAt({ [DEPOT]: 2 }),
  isCountedNow = true,
  others = {},
  ...given
}: Given) {
  const { outs = [outWith('70')], earlier = [moveOf(2), moveOf(-2)], taken = [moveOf(2)] } = given;
  const { isDepotOpen = true, atDepot = 5, deleted = [] } = given;
  const { book, stored, locations, unitsAt } = new LocationWorld();
  locations.set(MAIN, MAIN_LOCATION);
  locations.set(DEPOT, { ...MAIN_LOCATION, id: DEPOT, isDefault: false, holdsRest: false, isOpen: isDepotOpen });
  unitsAt('42', DEPOT, atDepot);
  const journal: MovementDraft[] = [];
  const remembered = new Map<string, readonly ParcelOut[]>(Object.entries({ '5': outs, ...others }));
  const outsOf = (_scope: unknown, ids: readonly string[]) =>
    Promise.resolve(new Map([...remembered].filter(([id]) => ids.includes(id))));
  const ports = {
    placed: { ofFulfilment: (_store: unknown, id: string) => Promise.resolve(id === '70' ? earlier : taken) },
    origins: {
      outsOf,
      lockedOutsOf: outsOf,
      setOuts: (_scope: unknown, id: string, next: readonly ParcelOut[]) =>
        Promise.resolve(void remembered.set(id, next)),
    },
    locks: {
      order: () =>
        Promise.resolve({
          ...{ names: new Map([['42', 'Shirt']]), lostEndId: null, hasReachedBuyer: false },
          place: 'away' as const,
        }),
      stock: (_scope: unknown, ids: readonly string[]) => Promise.resolve(new Map(ids.map((id) => [id, `SKU-${id}`]))),
    },
    placer: new ShelfPlacer({ locations: stored, book, origins: { of: () => Promise.resolve(null) } }),
    items: {
      countsOf: (_scope: unknown, { variantId }: { readonly variantId: string }) =>
        Promise.resolve(variantId === '42' ? counts : wholeCounts()),
      countDatesOf: () =>
        Promise.resolve({
          everywhere: STARTED_AT,
          atRest: undefined,
          perLocation: new Map([
            [DEPOT, COUNTED_AT],
            [MAIN, COUNTED_LATER_AT],
          ]),
        }),
    },
    products: {
      namesOfExisting: (_store: unknown, ids: readonly string[]) =>
        Promise.resolve(new Map(ids.filter((id) => !deleted.includes(id)).map((id) => [id, `Product ${id}`]))),
    },
    shelf: { variantOf: () => Promise.resolve({ productId: '3', isCounted: isCountedNow }) },
    movements: { record: (_scope: unknown, draft: MovementDraft) => Promise.resolve(void journal.push(draft)) },
  };
  return { units: new FoundUnits(ports), unitsBack: new UnitsBack(ports), journal, remembered };
}

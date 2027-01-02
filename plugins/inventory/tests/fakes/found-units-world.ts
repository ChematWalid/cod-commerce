import { FoundUnits } from '../../application/locations/found-units.service';
import { ShelfPlacer } from '../../application/locations/shelf-placer.service';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { BucketCounts, MovementDraft } from '../../domain/ports/movement-recorder.port';
import type { PlacedMove } from '../../domain/ports/placed-moves.port';
import { countsAt, wholeCounts } from './bucket-counts';
import { MAIN_LOCATION } from './location-rows';
import { LocationWorld } from './location-world';

export const MAIN = MAIN_LOCATION.id;
export const DEPOT = '8';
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
}

export function foundUnitsWorld({
  counts = countsAt({ [DEPOT]: 2 }),
  isCountedNow = true,
  others = {},
  ...given
}: Given) {
  const { outs = [outWith('70')], earlier = [moveOf(2), moveOf(-2)], taken = [moveOf(2)] } = given;
  const { isDepotOpen = true, atDepot = 5 } = given;
  const { book, stored, locations, unitsAt } = new LocationWorld();
  locations.set(MAIN, MAIN_LOCATION);
  locations.set(DEPOT, { ...MAIN_LOCATION, id: DEPOT, isDefault: false, holdsRest: false, isOpen: isDepotOpen });
  unitsAt('42', DEPOT, atDepot);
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
    placer: new ShelfPlacer({ locations: stored, book, origins: { of: () => Promise.resolve(null) } }),
    items: { countsOf: (_scope, { variantId }) => Promise.resolve(variantId === '42' ? counts : wholeCounts()) },
    shelf: { variantOf: () => Promise.resolve({ productId: '3', isCounted: isCountedNow }) },
    movements: { record: (_scope, draft) => Promise.resolve(void journal.push(draft)) },
  });
  return { units, journal, remembered };
}

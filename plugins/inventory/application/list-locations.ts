import type { StockPlaceView, TenantScope } from '@cod/shared';
import type { StoreLocations } from '../domain/ports/locations.port';
import type { StoreScope } from '../domain/ports/stock-desk.port';
import type { StockRow } from '../domain/ports/stock-reads.port';
import { LOCATIONS_TO_CHOOSE_MIN } from '../domain/constants';

export interface ListLocationPorts {
  readonly locations: Pick<StoreLocations, 'ofStore'>;
  readonly places: {
    atPlace(
      store: StoreScope,
      variantIds: readonly string[],
    ): Promise<ReadonlyMap<string, ReadonlyMap<string, number>>>;
  };
}

export type PlacesOfVariant = ReadonlyMap<string, readonly StockPlaceView[]>;

export async function placesInList(
  ports: ListLocationPorts,
  scope: TenantScope,
  rows: readonly StockRow[],
  placedStoreIds: ReadonlySet<string>,
): Promise<PlacesOfVariant> {
  const found = new Map<string, readonly StockPlaceView[]>();
  for (const storeId of new Set(rows.map((row) => row.storeId))) {
    if (!placedStoreIds.has(storeId)) continue;
    const store = { scope, storeId };
    const open = (await ports.locations.ofStore(store)).filter(({ isOpen }) => isOpen);
    if (open.length < LOCATIONS_TO_CHOOSE_MIN) continue;
    const variantIds = rows.filter((row) => row.storeId === storeId).map((row) => row.variantId);
    const units = await ports.places.atPlace(store, variantIds);
    for (const variantId of variantIds) {
      found.set(
        variantId,
        open.map(({ id, name }) => ({ locationId: id, name, quantity: units.get(variantId)?.get(id) ?? 0 })),
      );
    }
  }
  return found;
}

import type { TenantScope } from '@cod/shared';
import type { PlaceUnits } from '../../domain/locations/placed-units';
import { givenTo, type ShelfPart, takenFrom, type UnitsFor } from '../../domain/locations/shelf-parts';
import { storePlacesOf } from '../../domain/locations/store-places';
import type { StoreLocations } from '../../domain/ports/locations.port';
import type { ParcelOrigins } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import type { LocationBook } from './location-book.service';

export interface ShelfPlacerPorts {
  readonly locations: Pick<StoreLocations, 'ofStore' | 'lock'>;
  readonly book: Pick<LocationBook, 'atPlace'>;
  readonly origins: Pick<ParcelOrigins, 'of'>;
}

interface UnitsToTake {
  readonly variantId: string;
  readonly units: number;
  readonly from: PlaceUnits;
}

/** Splits the units an order's goods add to or take off the shelf over the store's locations, under the stock lock. */
export class ShelfPlacer {
  constructor(private readonly ports: ShelfPlacerPorts) {}

  async give(store: StoreScope, wanted: readonly UnitsFor[]): Promise<readonly ShelfPart[]> {
    return givenTo(wanted, storePlacesOf(await this.ports.locations.lock(store, 'share')));
  }

  async take(store: StoreScope, { variantId, units, from }: UnitsToTake): Promise<readonly ShelfPart[]> {
    const { restId } = storePlacesOf(await this.ports.locations.lock(store, 'share'));
    const held = (await this.ports.book.atPlace(store, [variantId])).get(variantId) ?? new Map<string, number>();
    return takenFrom(units, from, { held, restId });
  }

  async originOf(scope: TenantScope, parcelId: string | null): Promise<string | null> {
    return parcelId === null ? null : this.ports.origins.of(scope, parcelId);
  }

  async refusalOf(store: StoreScope, locationId: string): Promise<'unknownLocation' | 'locationClosed' | null> {
    const location = (await this.ports.locations.ofStore(store)).find(({ id }) => id === locationId);
    if (location === undefined) return 'unknownLocation';
    return location.isOpen ? null : 'locationClosed';
  }
}

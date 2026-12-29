import type { StockLocation } from '../../domain/locations/stock-location';
import type { StoreLocations, UnitsElsewhere } from '../../domain/ports/locations.port';

export const MAIN_LOCATION: StockLocation = {
  id: '5',
  name: 'My store',
  kind: 'warehouse',
  wilayaCode: null,
  address: null,
  shipsFromHere: true,
  holdsRest: true,
  isDefault: true,
  isOpen: true,
  closedAt: null,
};

export class LocationRows {
  readonly calls: string[] = [];
  readonly locations = new Map<string, StockLocation>();
  private readonly units = new Map<string, number>();

  readonly stored: StoreLocations = {
    ofStore: () => Promise.resolve([...this.locations.values()]),
    lock: (_store, mode) => {
      this.calls.push(`lock for ${mode}`);
      return Promise.resolve([...this.locations.values()]);
    },
    insert: (_store, location) => {
      this.locations.set(location.id, location);
      return Promise.resolve();
    },
    change: (_store, id, change) => {
      this.calls.push(`change ${id} ${Object.keys(change).join(',')}`);
      this.changeLocation(id, change);
      return Promise.resolve();
    },
  };

  readonly elsewhere: UnitsElsewhere = {
    ofVariants: (_store, variantIds) =>
      Promise.resolve(
        [...this.units].flatMap(([key, quantity]) => {
          const [variantId = '', locationId = ''] = key.split('@');
          return variantIds.includes(variantId) ? [{ variantId, locationId, quantity }] : [];
        }),
      ),
    isAnyAt: (_store, locationId) =>
      Promise.resolve([...this.units.keys()].some((key) => key.endsWith(`@${locationId}`))),
    lockedAt: (_store, variantId, locationId) => Promise.resolve(this.units.get(`${variantId}@${locationId}`) ?? 0),
    set: (_store, { variantId, locationId, quantity }) => {
      this.setUnits(variantId, locationId, quantity);
      return Promise.resolve();
    },
    forget: (_store, variantId) => {
      this.calls.push(`forget places of ${variantId}`);
      for (const key of this.units.keys()) if (key.startsWith(`${variantId}@`)) this.units.delete(key);
      return Promise.resolve();
    },
  };

  changeLocation(id: string, change: Partial<StockLocation>): void {
    const location = this.locations.get(id);
    if (location !== undefined) this.locations.set(id, { ...location, ...change });
  }

  setUnits(variantId: string, locationId: string, quantity: number): void {
    if (quantity === 0) this.units.delete(`${variantId}@${locationId}`);
    else this.units.set(`${variantId}@${locationId}`, quantity);
  }
}

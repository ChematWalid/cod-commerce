import type { LocationDetails } from '@cod/shared';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationBook } from '../../application/locations/location-book.service';
import type { StockLocation } from '../../domain/locations/stock-location';
import type { LocationActivity, LocationPorts } from '../../domain/ports/locations.port';
import type { StockRequest } from '../../domain/ports/stock-desk.port';
import { CALLER, RequestKeys } from './stock-world';

export const DEPOT: LocationDetails = {
  name: 'Depot',
  kind: 'warehouse',
  wilayaCode: '16',
  address: null,
  shipsFromHere: true,
};
const NOW = new Date('2026-12-28T10:00:00Z');

export class LocationWorld {
  readonly calls: string[] = [];
  readonly activities: LocationActivity[] = [];
  readonly locations = new Map<string, StockLocation>();
  readonly onHand = new Map<string, number>();
  private readonly requests = new RequestKeys('1');
  private readonly elsewhere = new Map<string, number>();
  private readonly ports: LocationPorts = this.portsOfWorld();
  readonly unitsElsewhere = this.ports.elsewhere;
  isSending = false;
  readonly admin = new LocationAdminService(this.ports, () => NOW);
  readonly book = new LocationBook(this.ports);

  opened(): string {
    const first = { ...DEPOT, id: '5', name: 'My store', wilayaCode: null, isOpen: true, closedAt: null };
    this.locations.set(first.id, { ...first, holdsRest: true, isDefault: true });
    return first.id;
  }

  added(details: LocationDetails, request: StockRequest = this.requests.fresh()): Promise<string> {
    return this.admin.create(CALLER, details, request);
  }

  private changeLocation(id: string, change: Partial<StockLocation>): void {
    const location = this.locations.get(id);
    if (location !== undefined) this.locations.set(id, { ...location, ...change });
  }

  private portsOfWorld(): LocationPorts {
    return {
      locations: {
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
      },
      elsewhere: {
        ofVariants: (_store, variantIds) =>
          Promise.resolve(
            [...this.elsewhere].flatMap(([key, quantity]) => {
              const [variantId = '', locationId = ''] = key.split('@');
              return variantIds.includes(variantId) ? [{ variantId, locationId, quantity }] : [];
            }),
          ),
        isAnyAt: (_store, locationId) =>
          Promise.resolve([...this.elsewhere.keys()].some((key) => key.endsWith(`@${locationId}`))),
        lockedAt: (_store, variantId, locationId) =>
          Promise.resolve(this.elsewhere.get(`${variantId}@${locationId}`) ?? 0),
        set: (_store, { variantId, locationId, quantity }) => {
          if (quantity === 0) this.elsewhere.delete(`${variantId}@${locationId}`);
          else this.elsewhere.set(`${variantId}@${locationId}`, quantity);
          return Promise.resolve();
        },
      },
      levels: {
        levelsOf: (_scope, variantIds) =>
          Promise.resolve(new Map(variantIds.map((id) => [id, { onHand: this.onHand.get(id) ?? 0, allocated: 0 }]))),
      },
      placed: { isSendingFrom: () => Promise.resolve(this.isSending) },
      requests: this.requests,
      activity: {
        recordLocation: (_caller, activity) => {
          this.activities.push(activity);
          return Promise.resolve();
        },
      },
    };
  }
}

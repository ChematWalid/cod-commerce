import type { LocationDetails } from '@cod/shared';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationBook } from '../../application/locations/location-book.service';
import type { LocationActivity, LocationPorts } from '../../domain/ports/locations.port';
import type { ShippingOrder } from '../../domain/ports/placed-moves.port';
import type { StockRequest } from '../../domain/ports/stock-desk.port';
import { LocationRows, MAIN_LOCATION } from './location-rows';
import { RequestKeys } from './request-keys';
import { CALLER } from './stock-world';

export const DEPOT: LocationDetails = {
  name: 'Depot',
  kind: 'warehouse',
  wilayaCode: '16',
  address: null,
  shipsFromHere: true,
};
const NOW = new Date('2026-12-28T10:00:00Z');

export class LocationWorld {
  private readonly rows = new LocationRows();
  readonly calls = this.rows.calls;
  readonly activities: LocationActivity[] = [];
  readonly locations = this.rows.locations;
  readonly onHand = new Map<string, number>();
  private readonly requests = new RequestKeys('1');
  private readonly ports: LocationPorts = this.portsOfWorld();
  readonly unitsElsewhere = this.ports.elsewhere;
  readonly stored = this.rows.stored;
  readonly unitsAt = this.rows.setUnits.bind(this.rows);
  readonly changeLocation = this.rows.changeLocation.bind(this.rows);
  readonly shipping: ShippingOrder[] = [];
  readonly visibleOrderIds = new Set<string>();
  unitsReads = 0;
  readonly admin = new LocationAdminService(this.ports, () => NOW);
  readonly book = new LocationBook(this.ports);

  opened(): string {
    this.locations.set(MAIN_LOCATION.id, MAIN_LOCATION);
    return MAIN_LOCATION.id;
  }

  added(details: LocationDetails, request: StockRequest = this.requests.fresh()): Promise<string> {
    return this.admin.create(CALLER, details, request);
  }

  private portsOfWorld(): LocationPorts {
    return {
      locations: this.rows.stored,
      elsewhere: {
        ...this.rows.elsewhere,
        ofVariants: (store, variantIds) => {
          this.unitsReads += 1;
          return this.rows.elsewhere.ofVariants(store, variantIds);
        },
      },
      levels: {
        levelsOf: (_scope, variantIds) =>
          Promise.resolve(new Map(variantIds.map((id) => [id, { onHand: this.onHand.get(id) ?? 0, allocated: 0 }]))),
      },
      placed: { ordersShippingFrom: () => Promise.resolve(this.shipping) },
      visibleOrders: { among: () => Promise.resolve(this.visibleOrderIds) },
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

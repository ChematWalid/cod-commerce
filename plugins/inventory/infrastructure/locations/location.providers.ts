import type { Provider } from '@nestjs/common';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationBook } from '../../application/locations/location-book.service';
import type { LocationPorts } from '../../domain/ports/locations.port';
import { StockActivityAdapter } from '../stock-activity.adapter';
import { StockRequestKeyRepository } from '../stock-request-key.repository';
import { VendureShelf } from '../vendure-shelf';
import { StoreLocationsRepository } from './store-locations.repository';
import { UnitsElsewhereRepository } from './units-elsewhere.repository';

const LOCATION_PORTS = Symbol('LOCATION_PORTS');

export const LOCATION_PROVIDERS: Provider[] = [
  StoreLocationsRepository,
  UnitsElsewhereRepository,
  {
    provide: LOCATION_PORTS,
    useFactory: (
      locations: StoreLocationsRepository,
      elsewhere: UnitsElsewhereRepository,
      levels: VendureShelf,
      requests: StockRequestKeyRepository,
      activity: StockActivityAdapter,
    ): LocationPorts => ({ locations, elsewhere, levels, requests, activity }),
    inject: [
      StoreLocationsRepository,
      UnitsElsewhereRepository,
      VendureShelf,
      StockRequestKeyRepository,
      StockActivityAdapter,
    ],
  },
  {
    provide: LocationAdminService,
    useFactory: (ports: LocationPorts) => new LocationAdminService(ports, () => new Date()),
    inject: [LOCATION_PORTS],
  },
  {
    provide: LocationBook,
    useFactory: (ports: LocationPorts) => new LocationBook(ports),
    inject: [LOCATION_PORTS],
  },
];

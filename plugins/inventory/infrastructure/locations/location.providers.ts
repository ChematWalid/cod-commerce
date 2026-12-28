import type { Provider } from '@nestjs/common';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationBook } from '../../application/locations/location-book.service';
import type { LocationPorts } from '../../domain/ports/locations.port';
import { StockActivityAdapter } from '../stock-activity.adapter';
import { VendureShelf } from '../vendure-shelf';
import { LocationLifecycleHook } from './location-lifecycle.hook';
import { StoreLocationsRepository } from './store-locations.repository';
import { UnitsElsewhereRepository } from './units-elsewhere.repository';

const LOCATION_PORTS = Symbol('LOCATION_PORTS');

export const LOCATION_PROVIDERS: Provider[] = [
  StoreLocationsRepository,
  UnitsElsewhereRepository,
  LocationLifecycleHook,
  {
    provide: LOCATION_PORTS,
    useFactory: (
      locations: StoreLocationsRepository,
      elsewhere: UnitsElsewhereRepository,
      levels: VendureShelf,
      activity: StockActivityAdapter,
    ): LocationPorts => ({ locations, elsewhere, levels, activity }),
    inject: [StoreLocationsRepository, UnitsElsewhereRepository, VendureShelf, StockActivityAdapter],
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

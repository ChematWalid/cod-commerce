import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { LOCATIONS_SHORT_SOURCE } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationBook } from '../../application/locations/location-book.service';
import { TransferStockService } from '../../application/locations/transfer-stock.service';
import { MovementRecorder } from '../../application/movement-recorder.service';
import { LocationTelemetry } from '../../domain/ports/location-telemetry.port';
import type { LocationPorts } from '../../domain/ports/locations.port';
import { CatalogStockProducts } from '../catalog-stock-products';
import { InventoryItemRepository } from '../inventory-item.repository';
import { StockActivityAdapter } from '../stock-activity.adapter';
import { StockRequestKeyRepository } from '../stock-request-key.repository';
import { VendureShelf } from '../vendure-shelf';
import { VisibleOrdersAdapter } from '../visible-orders.adapter';
import { LocationSignals } from './location.signals';
import { PlacedMovesRepository } from './placed-moves.repository';
import { ShortPlacesQuery } from './short-places.query';
import { StoreLocationsRepository } from './store-locations.repository';
import { UnitsAwayQuery } from './units-away.query';
import { UnitsElsewhereRepository } from './units-elsewhere.repository';

const LOCATION_PORTS = Symbol('LOCATION_PORTS');

type TransferDependencies = [
  CatalogStockProducts,
  VendureShelf,
  InventoryItemRepository,
  LocationBook,
  StoreLocationsRepository,
  UnitsAwayQuery,
  MovementRecorder,
  StockRequestKeyRepository,
  StockActivityAdapter,
  SnowflakeIdGeneratorPort,
];

export const LOCATION_PROVIDERS: Provider[] = [
  StoreLocationsRepository,
  UnitsElsewhereRepository,
  UnitsAwayQuery,
  LocationSignals,
  { provide: LocationTelemetry, useExisting: LocationSignals },
  ShortPlacesQuery,
  { provide: LOCATIONS_SHORT_SOURCE, useExisting: ShortPlacesQuery },
  {
    provide: LOCATION_PORTS,
    // eslint-disable-next-line max-params -- wiring: one argument per dependency the use cases hold
    useFactory: (
      locations: StoreLocationsRepository,
      elsewhere: UnitsElsewhereRepository,
      levels: VendureShelf,
      placed: PlacedMovesRepository,
      requests: StockRequestKeyRepository,
      activity: StockActivityAdapter,
      signals: LocationSignals,
      visibleOrders: VisibleOrdersAdapter,
    ): LocationPorts => ({
      ...{ locations, elsewhere, levels, placed, requests, visibleOrders },
      activity: signals.telling(activity),
    }),
    inject: [
      StoreLocationsRepository,
      UnitsElsewhereRepository,
      VendureShelf,
      PlacedMovesRepository,
      StockRequestKeyRepository,
      StockActivityAdapter,
      LocationSignals,
      VisibleOrdersAdapter,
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
  {
    provide: TransferStockService,
    useFactory: (
      ...[products, shelf, items, book, locations, away, movements, requests, activity, ids]: TransferDependencies
    ) =>
      new TransferStockService({
        ...{ products, shelf, items, book, locations, away, movements, requests, activity },
        nextId: () => ids.next(),
        now: () => new Date(),
      }),
    inject: [
      CatalogStockProducts,
      VendureShelf,
      InventoryItemRepository,
      LocationBook,
      StoreLocationsRepository,
      UnitsAwayQuery,
      MovementRecorder,
      StockRequestKeyRepository,
      StockActivityAdapter,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
];

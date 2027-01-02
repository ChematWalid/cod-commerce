import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { CountBasis } from '../application/count-basis.service';
import { LocationBook } from '../application/locations/location-book.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { CountTelemetry } from '../domain/ports/count-telemetry.port';
import { CatalogStorefrontNews } from './catalog-storefront-news';
import { CountSignals } from './count.signals';
import { InventorySignals } from './inventory.signals';
import { InventoryItemRepository } from './inventory-item.repository';
import { ParcelOriginRepository } from './locations/parcel-origin.repository';
import { ShelfCountRepository } from './locations/shelf-count.repository';
import { StoreLocationsRepository } from './locations/store-locations.repository';
import { MovementJournalRepository } from './movement-journal.repository';
import { MovementRecordedOutbox } from './movement-recorded.outbox';
import { OpenShipmentsQuery } from './open-shipments.query';
import { SoldOutSignals } from './sold-out.signals';
import { VendureShelf } from './vendure-shelf';
import { VisibleOrdersAdapter } from './visible-orders.adapter';

type RecorderDependencies = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  SnowflakeIdGeneratorPort,
  CatalogStorefrontNews,
  LocationBook,
  CountBasis,
];

type BasisDependencies = [
  OpenShipmentsQuery,
  VisibleOrdersAdapter,
  StoreLocationsRepository,
  LocationBook,
  ParcelOriginRepository,
  InventoryItemRepository,
];

export const MOVEMENT_RECORDER_PROVIDERS: Provider[] = [
  VendureShelf,
  ShelfCountRepository,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  { provide: CountTelemetry, useClass: CountSignals },
  InventorySignals,
  SoldOutSignals,
  CatalogStorefrontNews,
  OpenShipmentsQuery,
  VisibleOrdersAdapter,
  {
    provide: CountBasis,
    useFactory: (...[shipments, visibleOrders, locations, places, origins, items]: BasisDependencies) =>
      new CountBasis({ shipments, visibleOrders, locations, places, origins, items }),
    inject: [
      OpenShipmentsQuery,
      VisibleOrdersAdapter,
      StoreLocationsRepository,
      LocationBook,
      ParcelOriginRepository,
      InventoryItemRepository,
    ],
  },
  {
    provide: MovementRecorder,
    useFactory: (...[shelf, items, journal, events, signals, ids, storefront, places, basis]: RecorderDependencies) =>
      new MovementRecorder({
        shelf,
        items,
        journal,
        events,
        signals,
        storefront,
        places,
        basis,
        nextId: () => ids.next(),
        now: () => new Date(),
      }),
    inject: [
      VendureShelf,
      InventoryItemRepository,
      MovementJournalRepository,
      MovementRecordedOutbox,
      InventorySignals,
      SNOWFLAKE_ID_GENERATOR,
      CatalogStorefrontNews,
      LocationBook,
      CountBasis,
    ],
  },
];

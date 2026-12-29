import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { LocationBook } from '../application/locations/location-book.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { CatalogStorefrontNews } from './catalog-storefront-news';
import { InventorySignals } from './inventory.signals';
import { InventoryItemRepository } from './inventory-item.repository';
import { ShelfCountRepository } from './locations/shelf-count.repository';
import { MovementJournalRepository } from './movement-journal.repository';
import { MovementRecordedOutbox } from './movement-recorded.outbox';
import { SoldOutSignals } from './sold-out.signals';
import { VendureShelf } from './vendure-shelf';

type RecorderDependencies = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  SnowflakeIdGeneratorPort,
  CatalogStorefrontNews,
  LocationBook,
];

export const MOVEMENT_RECORDER_PROVIDERS: Provider[] = [
  VendureShelf,
  ShelfCountRepository,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  SoldOutSignals,
  CatalogStorefrontNews,
  {
    provide: MovementRecorder,
    useFactory: (...[shelf, items, journal, events, signals, ids, storefront, places]: RecorderDependencies) =>
      new MovementRecorder({
        shelf,
        items,
        journal,
        events,
        signals,
        storefront,
        places,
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
    ],
  },
];

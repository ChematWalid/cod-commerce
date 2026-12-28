import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { MovementRecorder } from '../application/movement-recorder.service';
import { InventorySignals } from './inventory.signals';
import { InventoryItemRepository } from './inventory-item.repository';
import { MovementJournalRepository } from './movement-journal.repository';
import { MovementRecordedOutbox } from './movement-recorded.outbox';
import { VendureShelf } from './vendure-shelf';

type RecorderDependencies = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  SnowflakeIdGeneratorPort,
];

export const MOVEMENT_RECORDER_PROVIDERS: Provider[] = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  {
    provide: MovementRecorder,
    useFactory: (...[shelf, items, journal, events, signals, ids]: RecorderDependencies) =>
      new MovementRecorder({ shelf, items, journal, events, signals, nextId: () => ids.next(), now: () => new Date() }),
    inject: [
      VendureShelf,
      InventoryItemRepository,
      MovementJournalRepository,
      MovementRecordedOutbox,
      InventorySignals,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
];

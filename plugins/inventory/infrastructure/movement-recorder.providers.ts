import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { MovementRecorder } from '../application/movement-recorder.service';
import { InventoryItemRepository } from './inventory-item.repository';
import { MovementJournalRepository } from './movement-journal.repository';
import { MovementRecordedOutbox } from './movement-recorded.outbox';
import { VendureShelf } from './vendure-shelf';

type RecorderDependencies = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  SnowflakeIdGeneratorPort,
];

export const MOVEMENT_RECORDER_PROVIDERS: Provider[] = [
  VendureShelf,
  InventoryItemRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  {
    provide: MovementRecorder,
    useFactory: (...[shelf, items, journal, events, ids]: RecorderDependencies) =>
      new MovementRecorder({ shelf, items, journal, events, nextId: () => ids.next(), now: () => new Date() }),
    inject: [
      VendureShelf,
      InventoryItemRepository,
      MovementJournalRepository,
      MovementRecordedOutbox,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
];

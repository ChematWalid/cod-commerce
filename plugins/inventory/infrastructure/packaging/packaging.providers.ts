import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { PackagingAdminService } from '../../application/packaging/packaging-admin.service';
import { PackagingChooser } from '../../application/packaging/packaging-chooser.service';
import { PackagingFollower } from '../../application/packaging/packaging-follower.service';
import { PackagingListService } from '../../application/packaging/packaging-list.service';
import { PackagingRecorder } from '../../application/packaging/packaging-recorder.service';
import { CatalogStockProducts } from '../catalog-stock-products';
import { GoodsBackRepository } from '../goods-back.repository';
import { GoodsBookRepository } from '../goods-book.repository';
import { InventorySignals } from '../inventory.signals';
import { StoreLocationsRepository } from '../locations/store-locations.repository';
import { MovementJournalRepository } from '../movement-journal.repository';
import { MovementRecordedOutbox } from '../movement-recorded.outbox';
import { StockActivityAdapter } from '../stock-activity.adapter';
import { StockRequestKeyRepository } from '../stock-request-key.repository';
import { PackagingLinksRepository } from './packaging-links.repository';
import { PackagingUsesRepository } from './packaging-uses.repository';
import { PackagingRepository } from './packaging.repository';
import { PackagingSignals } from './packaging.signals';

type RecorderDependencies = [
  PackagingRepository,
  MovementJournalRepository,
  MovementRecordedOutbox,
  InventorySignals,
  PackagingSignals,
  SnowflakeIdGeneratorPort,
];
type AdminDependencies = [
  PackagingRepository,
  PackagingLinksRepository,
  CatalogStockProducts,
  StoreLocationsRepository,
  StockRequestKeyRepository,
  PackagingRecorder,
  StockActivityAdapter,
  PackagingSignals,
];
type FollowerDependencies = [
  PackagingUsesRepository,
  GoodsBookRepository,
  GoodsBackRepository,
  PackagingRepository,
  PackagingRecorder,
];

export const PACKAGING_PROVIDERS: Provider[] = [
  PackagingRepository,
  PackagingLinksRepository,
  PackagingUsesRepository,
  PackagingSignals,
  {
    provide: PackagingChooser,
    useFactory: (uses: PackagingUsesRepository, links: PackagingLinksRepository) =>
      new PackagingChooser({ uses, links }),
    inject: [PackagingUsesRepository, PackagingLinksRepository],
  },
  {
    provide: PackagingFollower,
    useFactory: (...[uses, goods, back, packagings, recorder]: FollowerDependencies) =>
      new PackagingFollower({ uses, goods, back, packagings, recorder }),
    inject: [PackagingUsesRepository, GoodsBookRepository, GoodsBackRepository, PackagingRepository, PackagingRecorder],
  },
  {
    provide: PackagingRecorder,
    useFactory: (...[packagings, journal, events, signals, telemetry, ids]: RecorderDependencies) =>
      new PackagingRecorder({
        ...{ packagings, journal, events, signals, telemetry },
        nextId: () => ids.next(),
        now: () => new Date(),
      }),
    inject: [
      PackagingRepository,
      MovementJournalRepository,
      MovementRecordedOutbox,
      InventorySignals,
      PackagingSignals,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
  {
    provide: PackagingAdminService,
    useFactory: (
      ...[packagings, links, products, locations, requests, recorder, activity, telemetry]: AdminDependencies
    ) =>
      new PackagingAdminService({
        ...{ packagings, links, products, locations, requests, recorder, activity, telemetry },
        now: () => new Date(),
      }),
    inject: [
      PackagingRepository,
      PackagingLinksRepository,
      CatalogStockProducts,
      StoreLocationsRepository,
      StockRequestKeyRepository,
      PackagingRecorder,
      StockActivityAdapter,
      PackagingSignals,
    ],
  },
  {
    provide: PackagingListService,
    useFactory: (packagings: PackagingRepository, links: PackagingLinksRepository, uses: PackagingUsesRepository) =>
      new PackagingListService({ packagings, links, uses }),
    inject: [PackagingRepository, PackagingLinksRepository, PackagingUsesRepository],
  },
];

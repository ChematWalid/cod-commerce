import { CatalogPackUpkeep, CatalogProductCommands } from '@cod/plugin-catalog';
import {
  BusinessStoreDirectory,
  type SnowflakeIdGeneratorPort,
  SNOWFLAKE_ID_GENERATOR,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { GetPackService } from '../application/get-pack.service';
import { PackPricesService } from '../application/pack-prices.service';
import type { PackPorts } from '../application/pack-ports';
import { PreviewPackService } from '../application/preview-pack.service';
import { RecomputePacksService } from '../application/recompute-packs.service';
import { SavePackService } from '../application/save-pack.service';
import {
  CATALOG_PRODUCTS,
  PACK_LOCK,
  PACK_PORTS,
  PACK_REPOSITORY,
  PACK_SIGNALS,
  PACK_TRANSACTION,
} from '../application/tokens';
import type { CatalogProductsPort } from '../domain/ports/catalog-products.port';
import type { PackLockPort } from '../domain/ports/pack-lock.port';
import type { PackRepositoryPort } from '../domain/ports/pack-repository.port';
import type { TransactionPort } from '../domain/ports/transaction.port';
import { CatalogProductsAdapter, PackProductsAdapter } from './catalog-products.adapter';
import { DemoPackSeedService } from './demo-pack-seed.service';
import { OtelPackSignals } from './pack-signals';
import { PackContentsReader } from './pack-contents.reader';
import { PackOptionsConvergeService } from './pack-options-converge.service';
import { PackRecomputeConsumer } from './pack-recompute.consumer';
import { PackUnitPriceResolver } from './pack-unit-price.resolver';
import { PgPackLock } from './pg-pack-lock';
import { TransactionAdapter } from './transaction.adapter';
import { TypeOrmPackRepository } from './typeorm-pack.repository';

/** A use case built from the port bundle. */
const useCase = (type: new (ports: PackPorts) => object): Provider => ({
  provide: type,
  useFactory: (ports: PackPorts) => new type(ports),
  inject: [PACK_PORTS],
});

/** Wires the pack use cases to their adapters, and the consumer and resolver to the use cases. */
export const PACK_PROVIDERS: Provider[] = [
  { provide: CATALOG_PRODUCTS, useClass: CatalogProductsAdapter },
  { provide: PACK_TRANSACTION, useClass: TransactionAdapter },
  { provide: PACK_LOCK, useClass: PgPackLock },
  {
    provide: PACK_REPOSITORY,
    useFactory: (factory: TenantRepositoryFactory, ids: SnowflakeIdGeneratorPort) =>
      new TypeOrmPackRepository(factory, ids),
    inject: [TenantRepositoryFactory, SNOWFLAKE_ID_GENERATOR],
  },
  {
    provide: PACK_PORTS,
    useFactory: (
      packs: PackRepositoryPort,
      catalog: CatalogProductsPort,
      transaction: TransactionPort,
      lock: PackLockPort,
    ): PackPorts => ({ packs, catalog, transaction, lock }),
    inject: [PACK_REPOSITORY, CATALOG_PRODUCTS, PACK_TRANSACTION, PACK_LOCK],
  },
  useCase(SavePackService),
  useCase(GetPackService),
  useCase(PreviewPackService),
  useCase(PackPricesService),
  {
    provide: RecomputePacksService,
    useFactory: (upkeep: CatalogPackUpkeep, ports: PackPorts, signals: OtelPackSignals) =>
      new RecomputePacksService({ ...ports, catalog: new PackProductsAdapter(upkeep), signals }),
    inject: [CatalogPackUpkeep, PACK_PORTS, OtelPackSignals],
  },
  {
    provide: PackRecomputeConsumer,
    useFactory: (upkeep: CatalogPackUpkeep, recomputing: RecomputePacksService) =>
      new PackRecomputeConsumer(upkeep, recomputing),
    inject: [CatalogPackUpkeep, RecomputePacksService],
  },
  {
    provide: PackOptionsConvergeService,
    useFactory: (
      directory: BusinessStoreDirectory,
      upkeep: CatalogPackUpkeep,
      packs: PackRepositoryPort,
      recomputing: RecomputePacksService,
    ) => new PackOptionsConvergeService(directory, upkeep, packs, recomputing),
    inject: [BusinessStoreDirectory, CatalogPackUpkeep, PACK_REPOSITORY, RecomputePacksService],
  },
  {
    provide: DemoPackSeedService,
    useFactory: (products: CatalogProductCommands, getting: GetPackService, saving: SavePackService) =>
      new DemoPackSeedService(products, getting, saving),
    inject: [CatalogProductCommands, GetPackService, SavePackService],
  },
  PackUnitPriceResolver,
  PackContentsReader,
  OtelPackSignals,
  { provide: PACK_SIGNALS, useExisting: OtelPackSignals },
];

import { STOREFRONT_SIGNALS } from '../application/tokens';
import { OtelStorefrontSignals } from './storefront.signals';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { CartQuoteUseCase } from '../application/cart-quote.use-case';
import { ProjectionService } from '../application/projection.service';
import { ShippingQuoteUseCase } from '../application/shipping-quote.use-case';
import { StorefrontCatalogService } from '../application/storefront-catalog.service';
import { StorefrontSearchService } from '../application/storefront-search.service';
import { CatalogProjectionSource } from './catalog-projection-source';
import { DeliveryPricingQuoteAdapter } from './delivery-quote.adapter';
import { OffersCartPricingAdapter } from './offers-cart-pricing.adapter';
import { PgProjectionLock } from './pg-projection-lock';
import { ProjectionBackfill } from './projection-backfill';
import { ProjectionNewsOutbox } from './projection-news.outbox';
import { StorefrontProjectionConsumer } from './projection.consumer';
import { StorefrontPacksReader } from './storefront-packs.reader';
import { CatalogStorefrontReads } from './storefront-reads.adapter';
import { TypeOrmStorefrontSearch } from './storefront-search.query';
import { TenancyStorefrontStore } from './tenancy-storefront-store.adapter';
import { TypeOrmProjectionRepository } from './typeorm-projection.repository';
import { TypeOrmSynonymRepository } from './typeorm-synonym.repository';

/**
 * Every provider of the storefront API: the adapters, the use cases built from them (catalog, search and quotes), the
 * consumer and the backfill.
 */
export const STOREFRONT_API_PROVIDERS: Provider[] = [
  TenancyStorefrontStore,
  CatalogProjectionSource,
  StorefrontPacksReader,
  CatalogStorefrontReads,
  PgProjectionLock,
  {
    provide: TypeOrmProjectionRepository,
    useFactory: (repositories: TenantRepositoryFactory, ids: SnowflakeIdGeneratorPort) =>
      new TypeOrmProjectionRepository(repositories, ids),
    inject: [TenantRepositoryFactory, SNOWFLAKE_ID_GENERATOR],
  },
  {
    provide: StorefrontCatalogService,
    useFactory: (
      stores: TenancyStorefrontStore,
      projection: TypeOrmProjectionRepository,
      reads: CatalogStorefrontReads,
    ) => new StorefrontCatalogService({ stores, projection, reads }),
    inject: [TenancyStorefrontStore, TypeOrmProjectionRepository, CatalogStorefrontReads],
  },
  {
    provide: TypeOrmStorefrontSearch,
    useFactory: (repositories: TenantRepositoryFactory) => new TypeOrmStorefrontSearch(repositories),
    inject: [TenantRepositoryFactory],
  },
  {
    provide: TypeOrmSynonymRepository,
    useFactory: (repositories: TenantRepositoryFactory, ids: SnowflakeIdGeneratorPort) =>
      new TypeOrmSynonymRepository(repositories, ids),
    inject: [TenantRepositoryFactory, SNOWFLAKE_ID_GENERATOR],
  },
  {
    provide: StorefrontSearchService,
    useFactory: (stores: TenancyStorefrontStore, search: TypeOrmStorefrontSearch, synonyms: TypeOrmSynonymRepository) =>
      new StorefrontSearchService({ stores, search, synonyms }),
    inject: [TenancyStorefrontStore, TypeOrmStorefrontSearch, TypeOrmSynonymRepository],
  },
  ProjectionNewsOutbox,
  {
    provide: ProjectionService,
    useFactory: (
      ...[stores, source, projection, locks, news]: [
        TenancyStorefrontStore,
        CatalogProjectionSource,
        TypeOrmProjectionRepository,
        PgProjectionLock,
        ProjectionNewsOutbox,
      ]
    ) => new ProjectionService({ stores, source, projection, locks, news }),
    inject: [
      TenancyStorefrontStore,
      CatalogProjectionSource,
      TypeOrmProjectionRepository,
      PgProjectionLock,
      ProjectionNewsOutbox,
    ],
  },
  DeliveryPricingQuoteAdapter,
  {
    provide: ShippingQuoteUseCase,
    useFactory: (stores: TenancyStorefrontStore, delivery: DeliveryPricingQuoteAdapter) =>
      new ShippingQuoteUseCase({ stores, delivery }),
    inject: [TenancyStorefrontStore, DeliveryPricingQuoteAdapter],
  },
  OffersCartPricingAdapter,
  {
    provide: CartQuoteUseCase,
    useFactory: (stores: TenancyStorefrontStore, pricing: OffersCartPricingAdapter, signals: OtelStorefrontSignals) =>
      new CartQuoteUseCase({ stores, pricing, signals }),
    inject: [TenancyStorefrontStore, OffersCartPricingAdapter, OtelStorefrontSignals],
  },
  StorefrontProjectionConsumer,
  ProjectionBackfill,
  OtelStorefrontSignals,
  { provide: STOREFRONT_SIGNALS, useExisting: OtelStorefrontSignals },
];

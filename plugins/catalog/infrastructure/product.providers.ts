import { type SnowflakeIdGeneratorPort, SNOWFLAKE_ID_GENERATOR, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import type { ProductPorts } from '../application/catalog-ports';
import { BrandService } from '../application/brand.service';
import { ClearPackOptionsService } from '../application/clear-pack-options.service';
import { CreateProductService } from '../application/create-product.service';
import { CreateProductWithVariantsService } from '../application/create-product-with-variants.service';
import { DemoCatalogSeedService } from '../application/demo-catalog-seed.service';
import { DeleteProductService } from '../application/delete-product.service';
import { GetProductService } from '../application/get-product.service';
import { HighlightService } from '../application/highlight.service';
import { ListProductsService } from '../application/list-products.service';
import { MediaLibraryService } from '../application/media-library.service';
import { PackChoicesService } from '../application/pack-choices.service';
import { ProductLookupService } from '../application/product-lookup.service';
import { RegisteredOnce } from '../application/registered-once';
import { SetProductStatusService } from '../application/set-product-status.service';
import { SlugAvailabilityService } from '../application/slug-availability.service';
import { TagService } from '../application/tag.service';
import {
  BRAND_REPOSITORY,
  CLOCK,
  COLLECTION_MEMBERSHIP_SOURCE_REGISTRAR,
  DESCRIPTION_SANITIZER,
  HIGHLIGHT_REPOSITORY,
  ID_GENERATOR,
  MEDIA_LOCK,
  MEDIA_REPOSITORY,
  MEDIA_STORAGE,
  ORDER_MANAGER_CHECK_REGISTRAR,
  PACK_OPTION_REPOSITORY,
  PRODUCT_CATALOG,
  PRODUCT_COLLECTION_REPOSITORY,
  PRODUCT_EVENTS,
  PRODUCT_LOOKUP,
  PRODUCT_PORTS,
  PRODUCT_SEARCH,
  PRODUCT_SETTINGS_REPOSITORY,
  SALE_STATES,
  SELL_PAST_STOCK,
  STOCK_GUARD_REGISTRAR,
  STORE_SETTINGS,
  TAG_REPOSITORY,
  TAXONOMY_LOCK,
  TRANSACTION,
} from '../application/tokens';
import { CatalogReadService } from '../application/catalog-read.service';
import { CollectionOptionsService } from '../application/collection-options.service';
import { SoldOutService } from '../application/sold-out.service';
import { UpdateProductService } from '../application/update-product.service';
import { WritePackValuesService } from '../application/write-pack-values.service';
import type { ClockPort } from '../domain/ports/clock.port';
import type { IdGeneratorPort } from '../domain/ports/id-generator.port';
import type { OrderManagerCheck } from '../domain/ports/order-manager-check.port';
import type { StockGuard } from '../domain/ports/stock-guard.port';
import { CatalogSellPastStock } from './catalog-sell-past-stock';
import { CollectionMembershipRegistry, registrarOf } from './collection-membership-registry';
import { HtmlDescriptionSanitizer } from './description-sanitizer';
import { OutboxProductEvents } from './product-changed.outbox';
import { SnowflakeCatalogIdGenerator } from './snowflake-id.generator';
import { PackOptionsReader } from './pack-options.reader';
import { toRequestContext } from './request-scope';
import { TenancyStoreSettings } from './tenancy-store-settings.adapter';
import { TransactionAdapter } from './transaction.adapter';
import { TypeOrmBrandRepository } from './typeorm-brand.repository';
import { TypeOrmHighlightRepository } from './typeorm-highlight.repository';
import { TypeOrmMediaRepository } from './typeorm-media.repository';
import { TypeOrmPackOptionRepository } from './typeorm-pack-option.repository';
import { TypeOrmProductCollectionRepository } from './typeorm-product-collection.repository';
import { TypeOrmProductSettingsRepository } from './typeorm-product-settings.repository';
import { TypeOrmTagRepository } from './typeorm-tag.repository';
import { PgProductLock } from './pg-product-lock';
import { PgMediaLock } from './pg-media-lock';
import { PgTaxonomyLock } from './pg-taxonomy-lock';
import { VendureAssetReads } from './vendure-asset-reads';
import { DefaultChannelExit } from './vendure-default-channel';
import { VendureMediaStorage } from './vendure-media-storage.adapter';
import { VendureOptionSync } from './vendure-option-sync';
import { VendureProductCatalog } from './vendure-product-catalog.adapter';
import { VendureProductLookup } from './vendure-product-lookup.adapter';
import { VendureProductStructure } from './vendure-product-structure';
import { VendureProductPages } from './vendure-product-pages';
import { VendureProductSearch } from './vendure-product-search.adapter';
import { VendureSaleStates } from './vendure-sale-states.query';
import { VendureVariantSync } from './vendure-variant-sync.adapter';

const SYSTEM_CLOCK: ClockPort = { now: () => new Date() };

/**
 * The token each bundle key is injected from, declared once: a key missing from `ProductPorts` or a port left out
 * fails typecheck, and the bundle factory pairs keys and adapters by name, never by position.
 */
export const PORT_TOKEN_OF = {
  products: PRODUCT_CATALOG,
  lookup: PRODUCT_LOOKUP,
  search: PRODUCT_SEARCH,
  events: PRODUCT_EVENTS,
  transaction: TRANSACTION,
  brands: BRAND_REPOSITORY,
  tags: TAG_REPOSITORY,
  highlights: HIGHLIGHT_REPOSITORY,
  settings: PRODUCT_SETTINGS_REPOSITORY,
  sellPastStock: SELL_PAST_STOCK,
  packOptions: PACK_OPTION_REPOSITORY,
  media: MEDIA_REPOSITORY,
  storage: MEDIA_STORAGE,
  collections: PRODUCT_COLLECTION_REPOSITORY,
  sanitizer: DESCRIPTION_SANITIZER,
  ids: ID_GENERATOR,
  clock: CLOCK,
  taxonomyLock: TAXONOMY_LOCK,
  mediaLock: MEDIA_LOCK,
  orderManagers: ORDER_MANAGER_CHECK_REGISTRAR,
  saleStates: SALE_STATES,
  stock: STOCK_GUARD_REGISTRAR,
  stores: STORE_SETTINGS,
} as const satisfies Record<keyof ProductPorts, symbol>;

const PORT_ENTRIES = Object.entries(PORT_TOKEN_OF) as readonly [keyof ProductPorts, symbol][];

/** A use case built from the port bundle. */
const useCase = (type: new (ports: ProductPorts) => object): Provider => ({
  provide: type,
  useFactory: (ports: ProductPorts) => new type(ports),
  inject: [PRODUCT_PORTS],
});

/** Wires the product, taxonomy and media library use cases to their adapters. */
export const PRODUCT_PROVIDERS: Provider[] = [
  VendureOptionSync,
  VendureVariantSync,
  DefaultChannelExit,
  PgProductLock,
  VendureProductPages,
  VendureProductStructure,
  { provide: PRODUCT_CATALOG, useClass: VendureProductCatalog },
  { provide: PRODUCT_LOOKUP, useClass: VendureProductLookup },
  { provide: PRODUCT_SEARCH, useClass: VendureProductSearch },
  { provide: PRODUCT_EVENTS, useClass: OutboxProductEvents },
  { provide: TRANSACTION, useClass: TransactionAdapter },
  { provide: BRAND_REPOSITORY, useClass: TypeOrmBrandRepository },
  { provide: PRODUCT_SETTINGS_REPOSITORY, useClass: TypeOrmProductSettingsRepository },
  { provide: PACK_OPTION_REPOSITORY, useClass: TypeOrmPackOptionRepository },
  { provide: MEDIA_REPOSITORY, useClass: TypeOrmMediaRepository },
  { provide: SELL_PAST_STOCK, useExisting: CatalogSellPastStock },
  VendureAssetReads,
  { provide: MEDIA_STORAGE, useClass: VendureMediaStorage },
  { provide: DESCRIPTION_SANITIZER, useClass: HtmlDescriptionSanitizer },
  { provide: CLOCK, useValue: SYSTEM_CLOCK },
  { provide: TAXONOMY_LOCK, useClass: PgTaxonomyLock },
  { provide: MEDIA_LOCK, useClass: PgMediaLock },
  // One registry for the module: team registers its check on it, the use cases read it (D2114, D2137).
  {
    provide: ORDER_MANAGER_CHECK_REGISTRAR,
    useFactory: () => new RegisteredOnce<OrderManagerCheck>('An order manager check'),
  },
  { provide: STOCK_GUARD_REGISTRAR, useFactory: () => new RegisteredOnce<StockGuard>('A stock guard') },
  { provide: SALE_STATES, useClass: VendureSaleStates },
  { provide: STORE_SETTINGS, useClass: TenancyStoreSettings },
  {
    provide: ID_GENERATOR,
    useFactory: (ids: SnowflakeIdGeneratorPort) => new SnowflakeCatalogIdGenerator(ids),
    inject: [SNOWFLAKE_ID_GENERATOR],
  },
  {
    provide: TAG_REPOSITORY,
    useFactory: (factory: TenantRepositoryFactory, ids: IdGeneratorPort) => new TypeOrmTagRepository(factory, ids),
    inject: [TenantRepositoryFactory, ID_GENERATOR],
  },
  {
    provide: HIGHLIGHT_REPOSITORY,
    useFactory: (factory: TenantRepositoryFactory, ids: IdGeneratorPort) =>
      new TypeOrmHighlightRepository(factory, ids),
    inject: [TenantRepositoryFactory, ID_GENERATOR],
  },
  // The catalog's own links until collection rules register their source on the registrar (D2309).
  {
    provide: PRODUCT_COLLECTION_REPOSITORY,
    useFactory: (factory: TenantRepositoryFactory, ids: IdGeneratorPort) =>
      new CollectionMembershipRegistry(new TypeOrmProductCollectionRepository(factory, ids)),
    inject: [TenantRepositoryFactory, ID_GENERATOR],
  },
  // Only `register` leaves the module: the registry's source methods would write links past every product check.
  {
    provide: COLLECTION_MEMBERSHIP_SOURCE_REGISTRAR,
    useFactory: registrarOf,
    inject: [PRODUCT_COLLECTION_REPOSITORY],
  },
  {
    provide: PRODUCT_PORTS,
    // Nest hands the adapters in `inject` order, which is PORT_ENTRIES' own order: each lands on its entry's key.
    useFactory: (...adapters: unknown[]): ProductPorts =>
      Object.fromEntries(PORT_ENTRIES.map(([key], index) => [key, adapters[index]])) as unknown as ProductPorts,
    inject: PORT_ENTRIES.map(([, token]) => token),
  },
  useCase(CreateProductService),
  useCase(UpdateProductService),
  useCase(GetProductService),
  useCase(ListProductsService),
  useCase(SetProductStatusService),
  useCase(DeleteProductService),
  useCase(SlugAvailabilityService),
  useCase(BrandService),
  useCase(TagService),
  useCase(HighlightService),
  useCase(MediaLibraryService),
  useCase(SoldOutService),
  useCase(CatalogReadService),
  useCase(CollectionOptionsService),
  useCase(DemoCatalogSeedService),
  useCase(CreateProductWithVariantsService),
  useCase(ProductLookupService),
  useCase(WritePackValuesService),
  useCase(ClearPackOptionsService),
  {
    provide: PackChoicesService,
    useFactory: (options: PackOptionsReader, products: CatalogReadService) =>
      new PackChoicesService({
        options: { of: (ctx, scope, variantIds) => options.of(toRequestContext(ctx), scope, variantIds) },
        products,
      }),
    inject: [PackOptionsReader, CatalogReadService],
  },
];

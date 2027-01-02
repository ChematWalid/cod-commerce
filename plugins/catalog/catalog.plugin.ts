import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CatalogTranslations } from './api/catalog-translations';
import { CollectionOptionsResolver } from './api/collection-options.resolver';
import { MediaActions } from './api/media-actions';
import { MediaController } from './api/media.controller';
import { MediaResolver } from './api/media.resolver';
import { MediaThrottle } from './api/media-throttle';
import { ProductActions } from './api/product-actions';
import { ProductReadUseCases, ProductWriteUseCases } from './api/product-use-cases';
import { PackOptionsController } from './api/pack-options.controller';
import { ProductReadController } from './api/product-read.controller';
import { ProductsController } from './api/products.controller';
import { ProductsResolver } from './api/products.resolver';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { SoldOutActions } from './api/sold-out-actions';
import { SoldOutController } from './api/sold-out.controller';
import { SoldOutResolver } from './api/sold-out.resolver';
import { catalogAdminApiSchema } from './api/schema';
import { BrandsController } from './api/brands.controller';
import { HighlightsController } from './api/highlights.controller';
import { TagsController } from './api/tags.controller';
import { TaxonomyActions } from './api/taxonomy-actions';
import { TaxonomyResolver } from './api/taxonomy.resolver';
import { CatalogReadService } from './application/catalog-read.service';
import { PackChoicesService } from './application/pack-choices.service';
import { DemoCatalogSeedService } from './application/demo-catalog-seed.service';
import {
  COLLECTION_MEMBERSHIP_SOURCE_REGISTRAR,
  ORDER_MANAGER_CHECK_REGISTRAR,
  STOCK_GUARD_REGISTRAR,
} from './application/tokens';
import {
  CatalogCommandReads,
  CatalogCommandWrites,
  CatalogPackEntries,
} from './infrastructure/catalog-command-use-cases';
import { CatalogProductCommands } from './infrastructure/catalog-product-commands';
import { CatalogProductFactsReader } from './infrastructure/catalog-product-facts';
import { CatalogProductQueries } from './infrastructure/catalog-product-queries';
import { CATALOG_ENTITIES } from './infrastructure/catalog-entities';
import { configureCatalogCustomFields } from './infrastructure/custom-fields';
import { PRODUCT_PROVIDERS } from './infrastructure/product.providers';
import { configureUncountedNewVariants } from './infrastructure/uncounted-new-variants';
import { VendureProductFactsQuery } from './infrastructure/vendure-product-facts.query';
import { ProductNamesReader } from './infrastructure/product-names.reader';
import { StoreProductsReader } from './infrastructure/store-products.reader';
import { ProductOrderManagersReader } from './infrastructure/product-order-managers.reader';
import { ProductParcelFactsReader } from './infrastructure/product-parcel-facts.reader';
import { PackOptionsReader } from './infrastructure/pack-options.reader';
import { PacksHoldingReader } from './infrastructure/packs-holding.reader';
import { CatalogSellPastStock } from './infrastructure/catalog-sell-past-stock';
import { CatalogStockVariants } from './infrastructure/catalog-stock-variants';
import { CatalogPackUpkeep } from './infrastructure/catalog-pack-upkeep';
import { CatalogOrderability } from './infrastructure/catalog-orderability';
import { CatalogProductNews } from './infrastructure/catalog-product-news';
import { CatalogStoreContexts, CatalogUpkeepContexts } from './infrastructure/store-context';

/** Every REST controller; the product read controller first, its `slug-availability` route before `:id` (D2103). */
export const CATALOG_REST_CONTROLLERS = [
  ProductReadController,
  ProductsController,
  BrandsController,
  TagsController,
  HighlightsController,
  MediaController,
  SoldOutController,
  PackOptionsController,
];

/**
 * The store catalog: products and variants on Vendure's own entities, with our fields and tables beside them
 * (D2100), the store's brands, tags and highlights, and the business's media library (D2113). This module only wires
 * the layers.
 */
@VendurePlugin({
  // `requirePermission` applies `@TenantScoped()`, whose guard resolves through tenancy's exports; product changes
  // go out through the outbox in the write transaction (D2127); `RateLimitPlugin` serves the upload limiter (D2138).
  imports: [PluginCommonModule, TenancyPlugin, PlatformOutboxPlugin, RateLimitPlugin],
  entities: CATALOG_ENTITIES,
  configuration: (config) => configureUncountedNewVariants(configureCatalogCustomFields(config)),
  providers: [
    ...PRODUCT_PROVIDERS,
    ProductWriteUseCases,
    ProductReadUseCases,
    ProductActions,
    TaxonomyActions,
    MediaActions,
    SoldOutActions,
    MediaThrottle,
    CatalogTranslations,
    CatalogProductQueries,
    VendureProductFactsQuery,
    CatalogProductFactsReader,
    CatalogCommandWrites,
    CatalogCommandReads,
    CatalogPackEntries,
    CatalogStoreContexts,
    CatalogUpkeepContexts,
    CatalogPackUpkeep,
    CatalogProductCommands,
    ProductNamesReader,
    StoreProductsReader,
    ProductOrderManagersReader,
    ProductParcelFactsReader,
    CatalogSellPastStock,
    CatalogStockVariants,
    PackOptionsReader,
    PacksHoldingReader,
    CatalogOrderability,
    CatalogProductNews,
  ],
  // The read facades of later sessions (D2104, D2109), the registrar team's order-manager check joins (D2114);
  // collection rules read product facts through the batched reader
  // (P2.S3, D2308) and register their membership source (D2309); other plugins inject them from their infrastructure.
  // The demo seed of the server app gets its products through `DemoCatalogSeedService` (D2129). Packs and imports
  // write through the explicit-scope facade `CatalogProductCommands` (D2201).
  exports: [
    CatalogProductQueries,
    ProductNamesReader,
    StoreProductsReader,
    ProductOrderManagersReader,
    ProductParcelFactsReader,
    CatalogProductFactsReader,
    CatalogProductCommands,
    CatalogSellPastStock,
    CatalogStockVariants,
    PackOptionsReader,
    PackChoicesService,
    PacksHoldingReader,
    CatalogPackUpkeep,
    CatalogOrderability,
    CatalogProductNews,
    CatalogReadService,
    DemoCatalogSeedService,
    ORDER_MANAGER_CHECK_REGISTRAR,
    STOCK_GUARD_REGISTRAR,
    COLLECTION_MEMBERSHIP_SOURCE_REGISTRAR,
  ],
  adminApiExtensions: {
    schema: catalogAdminApiSchema,
    resolvers: [ProductsResolver, TaxonomyResolver, MediaResolver, SoldOutResolver, CollectionOptionsResolver],
  },
  controllers: CATALOG_REST_CONTROLLERS,
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class CatalogPlugin implements NestModule {
  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CATALOG_REST_CONTROLLERS);
  }
}

import { CatalogPlugin } from '@cod/plugin-catalog';
import { PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { JobReconciler, PlatformJobsPlugin, PlatformQueues } from '@cod/plugin-platform-jobs';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type MiddlewareConsumer, type NestModule, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ImportRequestActors } from './api/actor-of';
import { BulkEditActions } from './api/bulk-edit-actions';
import { BulkEditController } from './api/bulk-edit.controller';
import { BulkEditResolver } from './api/bulk-edit.resolver';
import { ExportActions } from './api/export-actions';
import { ExportController } from './api/export.controller';
import { ExportResolver } from './api/export.resolver';
import { ImportExportCatalogController } from './api/import-export-catalog.controller';
import { ImportActions } from './api/import-actions';
import { ImportController } from './api/import.controller';
import { ImportResolver } from './api/import.resolver';
import { ImportThrottle } from './api/import-throttle';
import { ImportTranslations } from './api/import-translations';
import { LinkImportActions } from './api/link-import-actions';
import { LinkImportResolver } from './api/link-import.resolver';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { importAdminApiSchema } from './api/schema';
import { ScrapeController } from './api/scrape.controller';
import { OBJECT_STORAGE } from './application/tokens';
import { CATALOG_IMPORT_ENTITIES } from './infrastructure/catalog-import-entities';
import { ImportJobsReconcileSource } from './infrastructure/import-jobs.reconcile-source';
import { defineImportsExportsQueue } from './infrastructure/imports-exports.queue';
import { IMPORTS_EXPORTS_JOB_REGISTRAR } from './infrastructure/job-registrar';
import { ImportsExportsJobRegistry } from './infrastructure/job-registry';
import {
  type CatalogImportPluginOptions,
  currentCatalogImportOptions,
  setCatalogImportOptions,
} from './infrastructure/plugin-options';
import { CATALOG_IMPORT_PROVIDERS } from './infrastructure/providers';

/** Every REST controller of the plugin. */
export const CATALOG_IMPORT_REST_CONTROLLERS = [
  BulkEditController,
  ExportController,
  ImportExportCatalogController,
  ImportController,
  ScrapeController,
];

/**
 * Bulk edit, export and import of a store's products, link import and the AI hooks (D2200): the private object
 * storage (D2208), the job tables and the `imports-exports` queue with its kind registry (D2212). Products are only
 * written through catalog's explicit-scope facade (D2201); the import wizard, export dialog and bulk edit are its
 * dashboard (`dashboard/`). This module only wires the layers.
 */
@VendurePlugin({
  // Catalog exports the facade; platform-jobs the queues, semaphore and reconciler; the flags gate the AI hooks
  // (D2215); tenancy the tenant repositories and `requirePermission`; the rate limiter the budgets (D2217).
  imports: [PluginCommonModule, TenancyPlugin, PlatformJobsPlugin, PlatformFlagsPlugin, RateLimitPlugin, CatalogPlugin],
  entities: CATALOG_IMPORT_ENTITIES,
  providers: [
    ...CATALOG_IMPORT_PROVIDERS,
    BulkEditActions,
    ExportActions,
    ImportActions,
    ImportRequestActors,
    ImportThrottle,
    ImportTranslations,
    LinkImportActions,
  ],
  // Order exports (P4.S2, D4208) write their files to the same private bucket.
  exports: [IMPORTS_EXPORTS_JOB_REGISTRAR, OBJECT_STORAGE],
  adminApiExtensions: {
    schema: importAdminApiSchema,
    resolvers: [BulkEditResolver, ExportResolver, ImportResolver, LinkImportResolver],
  },
  controllers: CATALOG_IMPORT_REST_CONTROLLERS,
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class CatalogImportPlugin implements OnModuleInit, NestModule {
  constructor(
    @Inject(PlatformQueues) private readonly queues: PlatformQueues,
    @Inject(ImportsExportsJobRegistry) private readonly registry: ImportsExportsJobRegistry,
    @Inject(JobReconciler) private readonly reconciler: JobReconciler,
    @Inject(ImportJobsReconcileSource) private readonly reconcileSource: ImportJobsReconcileSource,
  ) {}

  /**
   * Registers the plugin with its storage, scraper and environment, validated here (D2208). A second call replaces
   * the options; the providers read them when the app is built.
   * @throws Error for the memory storage or the fixture scraper in production
   */
  static init(options: CatalogImportPluginOptions): typeof CatalogImportPlugin {
    setCatalogImportOptions(options);
    return CatalogImportPlugin;
  }

  /** The options the last {@link CatalogImportPlugin.init} set. */
  static get options(): CatalogImportPluginOptions | undefined {
    return currentCatalogImportOptions();
  }

  /** Defines the queue (its one definer, D2212) and hands the job tables to the reconciler. */
  onModuleInit(): void {
    defineImportsExportsQueue(this.queues, this.registry);
    this.reconciler.registerSource(this.reconcileSource);
  }

  /** Gives the REST routes a translator, so refusals read in the caller's language. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CATALOG_IMPORT_REST_CONTROLLERS);
  }
}

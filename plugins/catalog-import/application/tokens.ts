/** DI tokens of catalog-import's ports. */
export const OBJECT_STORAGE = Symbol('catalog-import.ObjectStorage');
export const CATALOG_PRODUCTS = Symbol('catalog-import.CatalogProducts');
export const JOB_REPOSITORY = Symbol('catalog-import.JobRepository');
export const JOB_SCAN = Symbol('catalog-import.JobScan');
export const IMPORT_LOGGER = Symbol('catalog-import.Logger');
export const UNIT_OF_WORK = Symbol('catalog-import.UnitOfWork');
export const PRODUCT_ACTIVITY = Symbol('catalog-import.ProductActivity');
export const SPREADSHEET_FORMATS = Symbol('catalog-import.SpreadsheetFormats');
export const CATALOG_EXPORT_READS = Symbol('catalog-import.CatalogExportReads');
export const PRODUCT_ORIGINS = Symbol('catalog-import.ProductOrigins');
export const EXPORT_JOBS = Symbol('catalog-import.ExportJobs');
export const IMPORT_JOBS = Symbol('catalog-import.ImportJobs');
export const IMPORT_ROWS = Symbol('catalog-import.ImportRows');
export const CATALOG_IMPORT = Symbol('catalog-import.CatalogImport');
export const PRODUCT_ORIGIN_WRITES = Symbol('catalog-import.ProductOriginWrites');
export const LINK_SCRAPER = Symbol('catalog-import.LinkScraper');
export const LINK_JOBS = Symbol('catalog-import.LinkJobs');
export const AI_SWITCH = Symbol('catalog-import.AiSwitch');
export const PRODUCT_POLISHER = Symbol('catalog-import.ProductPolisher');
export const PRODUCT_TEXTS = Symbol('catalog-import.ProductTexts');
/** The job run's {@link ImportSignalsPort}. */
export const IMPORT_SIGNALS = Symbol('catalog-import.ImportSignals');

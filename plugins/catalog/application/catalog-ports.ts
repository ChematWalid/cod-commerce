import type { BrandRepositoryPort } from '../domain/ports/brand-repository.port';
import type { CollectionMembershipSource } from '../domain/ports/collection-membership-source.port';
import type { ClockPort } from '../domain/ports/clock.port';
import type { DescriptionSanitizerPort } from '../domain/ports/description-sanitizer.port';
import type { HighlightRepositoryPort } from '../domain/ports/highlight-repository.port';
import type { IdGeneratorPort } from '../domain/ports/id-generator.port';
import type { MediaLockPort } from '../domain/ports/media-lock.port';
import type { MediaRepositoryPort } from '../domain/ports/media-repository.port';
import type { MediaStoragePort } from '../domain/ports/media-storage.port';
import type { OrderManagerCheckSource } from '../domain/ports/order-manager-check.port';
import type { PackOptionRepositoryPort } from '../domain/ports/pack-option-repository.port';
import type { ProductCatalogPort } from '../domain/ports/product-catalog.port';
import type { ProductEventsPort } from '../domain/ports/product-events.port';
import type { ProductLookupPort } from '../domain/ports/product-lookup.port';
import type { ProductSearchPort } from '../domain/ports/product-search.port';
import type { ProductSettingsRepositoryPort } from '../domain/ports/product-settings-repository.port';
import type { SaleStatesPort } from '../domain/ports/sale-states.port';
import type { SellPastStockPort } from '../domain/ports/sell-past-stock.port';
import type { StockGuardSource } from '../domain/ports/stock-guard.port';
import type { StoreSettingsPort } from '../domain/ports/store-settings.port';
import type { TagRepositoryPort } from '../domain/ports/tag-repository.port';
import type { TaxonomyLockPort } from '../domain/ports/taxonomy-lock.port';
import type { TransactionPort } from '../domain/ports/transaction.port';

/**
 * Everything the product and taxonomy use cases reach the outside through; one bundle, wired once
 * (product.providers.ts).
 */
export interface ProductPorts {
  readonly products: ProductCatalogPort;
  /** SKU matching and id paging for imports and exports (D2201, D2218). */
  readonly lookup: ProductLookupPort;
  readonly search: ProductSearchPort;
  readonly events: ProductEventsPort;
  readonly transaction: TransactionPort;
  readonly brands: BrandRepositoryPort;
  readonly tags: TagRepositoryPort;
  readonly highlights: HighlightRepositoryPort;
  readonly settings: ProductSettingsRepositoryPort;
  readonly sellPastStock: SellPastStockPort;
  readonly packOptions: PackOptionRepositoryPort;
  readonly media: MediaRepositoryPort;
  /** The files behind the media library (D2113). */
  readonly storage: MediaStoragePort;
  /** Which collections hold the store's products: the catalog's table until collection rules register (D2309). */
  readonly collections: CollectionMembershipSource;
  readonly sanitizer: DescriptionSanitizerPort;
  readonly ids: IdGeneratorPort;
  readonly clock: ClockPort;
  /** Keeps product saves and taxonomy deletes apart. */
  readonly taxonomyLock: TaxonomyLockPort;
  /** Keeps product saves and media deletes apart (D2128). */
  readonly mediaLock: MediaLockPort;
  /** Team's order-manager check, once registered (D2114). */
  readonly orderManagers: OrderManagerCheckSource;
  readonly saleStates: SaleStatesPort;
  readonly stock: StockGuardSource;
  /** The caller's store and its sold-out behaviour, from tenancy (D2106, D2142). */
  readonly stores: StoreSettingsPort;
}

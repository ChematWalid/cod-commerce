import type { ProductChangeKind, SoldOutBehavior, TenantScope } from '@cod/shared';
import type { ProductPorts } from '../../application/catalog-ports';
import { RegisteredOnce } from '../../application/registered-once';
import type { CoreId } from '../../domain/core-id';
import type { OperationContext } from '../../domain/ports/operation-context';
import type { OrderManagerCheck } from '../../domain/ports/order-manager-check.port';
import type { StockGuard } from '../../domain/ports/stock-guard.port';
import type { ActiveStore } from '../../domain/ports/store-settings.port';
import { CollectionMembershipRegistry } from '../../infrastructure/collection-membership-registry';
import type { StoreScope } from '../../domain/store-scope';
import { newId, T0 } from '../support/builders';
import { InMemoryBrandRepository } from './in-memory-brand-repository';
import { InMemoryHighlightRepository } from './in-memory-highlight-repository';
import { InMemoryMediaRepository } from './in-memory-media-repository';
import { InMemoryMediaStorage } from './in-memory-media-storage';
import { InMemoryPackOptionRepository } from './in-memory-pack-option-repository';
import { InMemoryProductCatalog, storeContext } from './in-memory-product-catalog';

/** The store a fake context stands for (see `storeContext`). */
const storeOf = (ctx: OperationContext): string => (ctx as unknown as { storeId: string }).storeId;
import { InMemoryProductCollectionRepository } from './in-memory-product-collection-repository';
import { InMemoryProductSettingsRepository } from './in-memory-product-settings-repository';
import { InMemorySaleStates } from './in-memory-sale-states';
import { InMemoryTagRepository } from './in-memory-tag-repository';

/** One `product.changed` event a use case published. */
export interface PublishedEvent {
  readonly scope: StoreScope;
  readonly productId: CoreId;
  readonly change: ProductChangeKind;
}

/** Every fake behind the product use cases, the events they publish, and a context per store. */
export class ProductWorld {
  readonly products = new InMemoryProductCatalog();
  readonly brands = new InMemoryBrandRepository();
  readonly tags = new InMemoryTagRepository();
  readonly highlights = new InMemoryHighlightRepository();
  readonly settings = new InMemoryProductSettingsRepository();
  readonly packOptions = new InMemoryPackOptionRepository();
  readonly saleStates = new InMemorySaleStates(this.products, this.settings);
  readonly soldPastStock: CoreId[] = [];
  readonly media = new InMemoryMediaRepository();
  readonly storage = new InMemoryMediaStorage();
  readonly collections = new InMemoryProductCollectionRepository();
  /** The membership the use cases read: the table above until a test registers a source (D2309). */
  readonly membership = new CollectionMembershipRegistry(this.collections);
  /** Where a test registers a fake team check (D2114); empty by default, like a server without team. */
  readonly orderManagerChecks = new RegisteredOnce<OrderManagerCheck>('An order manager check');
  readonly stockGuard = new RegisteredOnce<StockGuard>('A stock guard');
  readonly events: PublishedEvent[] = [];
  /** The store each store context resolves to for public reads (D2142); none until {@link openStore}. */
  private readonly activeStores = new Map<string, ActiveStore>();
  /** Product ids the fake search answers with, whatever the text. */
  searchHits: CoreId[] = [];
  /** Transactions run, so a test can tell a write ran inside one. */
  transactions = 0;
  /** Taxonomy and media locks taken outside a transaction, where they would end at once. */
  locksOutsideTransaction = 0;
  /** `product.changed` events published outside a transaction, where they would not commit with the change. */
  eventsOutsideTransaction = 0;
  /** The business each taxonomy or media lock was keyed by, in call order. */
  readonly lockBusinesses: string[] = [];
  private openTransactions = 0;

  readonly ports: ProductPorts = {
    products: this.products,
    lookup: this.products,
    search: { matchingProductIds: () => Promise.resolve(this.searchHits) },
    events: {
      publish: (_ctx, scope, productId, change) => {
        if (this.openTransactions === 0) this.eventsOutsideTransaction += 1;
        this.events.push({ scope, productId, change });
        return Promise.resolve();
      },
    },
    transaction: {
      run: async <T>(ctx: OperationContext, _scope: TenantScope, work: (tx: OperationContext) => Promise<T>) => {
        this.transactions += 1;
        this.openTransactions += 1;
        try {
          return await work(ctx);
        } finally {
          this.openTransactions -= 1;
        }
      },
    },
    brands: this.brands,
    tags: this.tags,
    highlights: this.highlights,
    settings: this.settings,
    sellPastStock: {
      follow: (_ctx, _scope, productId) => {
        this.soldPastStock.push(productId);
        return Promise.resolve();
      },
    },
    packOptions: this.packOptions,
    media: this.media,
    storage: this.storage,
    collections: this.membership,
    // Marks the text so a test sees the sanitiser ran; the real allow-list is tested on its own.
    sanitizer: { sanitize: (html) => html.replaceAll(/<script>.*?<\/script>/g, '') },
    ids: { next: newId },
    clock: { now: () => T0 },
    taxonomyLock: {
      // Logged with the product calls, so a test sees which lock came first; an empty share takes nothing.
      share: (_ctx, scope, ids) => {
        if (ids.length > 0) this.lockCall(scope, `share:${[...ids].sort().join(',')}`);
        return Promise.resolve();
      },
      exclusive: (_ctx, scope, id) => {
        this.lockCall(scope, `exclusive:${id}`);
        return Promise.resolve();
      },
    },
    mediaLock: {
      share: (_ctx, scope, ids) => {
        if (ids.length > 0) this.lockCall(scope, `media-share:${[...new Set(ids)].sort().join(',')}`);
        return Promise.resolve();
      },
      exclusive: (_ctx, scope, id) => {
        this.lockCall(scope, `media-exclusive:${id}`);
        return Promise.resolve();
      },
    },
    orderManagers: this.orderManagerChecks,
    saleStates: this.saleStates,
    stock: this.stockGuard,
    stores: {
      activeStoreOf: (ctx) => Promise.resolve(this.activeStores.get(storeOf(ctx))),
      isChannelOf: (ctx, scope) => Promise.resolve(storeOf(ctx) === scope.storeId),
    },
  };

  /** Makes `scope`'s store the active store of its contexts, with `soldOutBehavior`, as tenancy would. */
  openStore(scope: StoreScope, soldOutBehavior: SoldOutBehavior): void {
    this.activeStores.set(scope.storeId, { scope, soldOutBehavior });
  }

  private lockCall(scope: TenantScope, call: string): void {
    if (this.openTransactions === 0) this.locksOutsideTransaction += 1;
    this.lockBusinesses.push(scope.businessId);
    this.products.calls.push(call);
  }

  /** The context of a call made in `scope`'s store channel. */
  ctxOf(scope: StoreScope): OperationContext {
    return storeContext(scope.storeId);
  }
}

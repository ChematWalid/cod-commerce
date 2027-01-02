import type { ActivityAction, MissingKind, TenantScope } from '@cod/shared';
import type { PackedProduct } from '../errors';
import type { PlaceUnits, UnitsFor } from '../locations/placed-units';
import type { StockLocation } from '../locations/stock-location';
import type { OpenShipment } from '../open-shipment';
import type { Shelf, StockItems, StorefrontNews } from './movement-recorder.port';

export interface StockCaller {
  readonly scope: TenantScope;
  readonly storeId: string;
  readonly actorId: number | null;
}

export type StoreScope = Pick<StockCaller, 'scope' | 'storeId'>;

export interface StockVariant {
  readonly variantId: string;
  readonly productId: string;
  readonly isPack: boolean;
  readonly name: string;
  readonly sku: string;
}

export interface KeptVariant extends StockVariant {
  readonly isRemoved: boolean;
}

export interface StockItem {
  readonly id: string;
  readonly variantId: string;
  readonly damagedQty: number;
  readonly lowQuantity: number | null;
  readonly unitCost: number | null;
  readonly shelfCounts: number;
}

export interface StockLevels {
  readonly onHand: number;
  readonly allocated: number;
}

/** The variant a SKU names in a store, compared as catalog does. */
export type SkuHolder = { readonly kind: 'one'; readonly variantId: string } | { readonly kind: 'none' | 'several' };

/** A store's own products; ids of any other store are left out. `variantsOf` has the live ones only, `keptVariantsOf` the removed ones too. */
export interface StockProducts {
  variantsOf(caller: StockCaller, variantIds: readonly string[]): Promise<ReadonlyMap<string, StockVariant>>;
  keptVariantsOf(caller: StockCaller, variantIds: readonly string[]): Promise<ReadonlyMap<string, KeptVariant>>;
  ofSkus(caller: StockCaller, skus: readonly string[]): Promise<ReadonlyMap<string, SkuHolder>>;
  productsInPack(caller: StockCaller, packProductId: string): Promise<readonly PackedProduct[]>;
  lockIfThere(caller: StockCaller, productId: string): Promise<void>;
}

export interface CountedShelf extends Shelf {
  lock(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlySet<string>>;
  countedAmong(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlySet<string>>;
  startCounting(scope: TenantScope, variantId: string): Promise<void>;
  stopCounting(scope: TenantScope, variantId: string): Promise<void>;
  levelsOf(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, StockLevels>>;
}

export interface StockItemBook {
  findById(caller: StockCaller, itemId: string): Promise<StockItem | null>;
  ofVariants(caller: StockCaller, variantIds: readonly string[]): Promise<readonly StockItem[]>;
  startCounting(caller: StockCaller, variant: StockVariant): Promise<StockItem>;
  change(
    caller: StockCaller,
    itemId: string,
    change: Partial<Pick<StockItem, 'damagedQty' | 'lowQuantity' | 'unitCost'>>,
  ): Promise<void>;
}

/** Where a store's units are; without a location named, its default one. */
export interface StockPlaces {
  /** The location, locked, once the variants' stock is. */
  openAt(store: StoreScope, locationId?: string): Promise<StockLocation>;
  unitsAt(store: StoreScope, variantIds: readonly string[], locationId?: string): Promise<ReadonlyMap<string, number>>;
  atPlace(store: StoreScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, PlaceUnits>>;
  forget(store: StoreScope, variantId: string): Promise<void>;
  openLocations(store: StoreScope): Promise<readonly StockLocation[]>;
}

export interface StockMoved {
  readonly transferId: string;
  readonly fromLocationId: string;
  readonly toLocationId: string;
  readonly quantity: number;
}

export interface MissingUnitsMoved {
  readonly settlementId: string;
  readonly returnId: string;
  readonly codOrderId: string;
  readonly from: MissingKind;
  readonly quantity: number;
}

export interface StockActivity {
  readonly action: ActivityAction;
  readonly variant: Pick<StockVariant, 'variantId' | 'name'>;
  readonly summary: string;
  readonly reason?: string;
  readonly moved?: StockMoved | MissingUnitsMoved;
}

export interface StockActivityLog {
  record(caller: StockCaller, activity: StockActivity): Promise<void>;
}

export interface StockRequest {
  readonly key: string;
  readonly target: string;
  readonly body: unknown;
}

export type RequestClaim = 'first' | 'repeated' | 'reused';

export interface ClaimedKey {
  readonly id: string;
  readonly claim: RequestClaim;
}

/** Claims the key in the business; `reused` when an earlier claim had another target or body. One under way is waited for. The id stays that of the first claim. */
export interface StockRequests {
  claim(caller: StockCaller, request: StockRequest): Promise<ClaimedKey>;
}

export type ShipmentsAsked = readonly [
  scope: TenantScope,
  storeIds: readonly string[],
  variantIds: readonly string[],
  answeredIds?: readonly string[],
];

export interface OpenShipments {
  openOrAnswered(...asked: ShipmentsAsked): Promise<readonly OpenShipment[]>;
}

export interface AwaitingPickup {
  ofVariant(store: StoreScope, variantId: string): Promise<readonly UnitsFor[]>;
}

/** Which of the orders the caller may see in the order list. */
export interface VisibleOrders {
  among(caller: Pick<StockCaller, 'scope'>, codOrderIds: readonly string[]): Promise<ReadonlySet<string>>;
}

export interface StockDeskPorts {
  readonly products: StockProducts;
  readonly shelf: CountedShelf;
  readonly items: StockItemBook & Pick<StockItems, 'counted'>;
  readonly places: StockPlaces;
  readonly activity: StockActivityLog;
  readonly shipments: OpenShipments;
  readonly visibleOrders: VisibleOrders;
  readonly requests: StockRequests;
  readonly storefront: StorefrontNews;
}

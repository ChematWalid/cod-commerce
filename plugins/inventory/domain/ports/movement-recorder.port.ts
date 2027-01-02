import type { TenantScope } from '@cod/shared';
import type { CountedShipment, ShipmentAnswer } from '../count-basis';
import type { Movement, StockBucket } from '../movement-types';
import type { UnitsAtPlace } from '../locations/placed-units';
import type { LastCountDates, LastShelfCounts } from '../locations/shelf-counts';
import type { SellableChange } from '../sellable';

export interface ItemRef {
  readonly storeId: string;
  readonly variantId: string;
  readonly name: string;
  readonly sku: string;
}

export interface MovementLinks {
  readonly codOrderId?: string;
  readonly parcelId?: string | null;
  readonly returnId?: string;
  readonly endId?: string | null;
  readonly locationId?: string;
  /** The closed location the units had left from, when they came back to `locationId` instead. */
  readonly closedLocationId?: string;
  readonly transferId?: string;
}

export interface CorrectedEntry {
  readonly movementId: string;
  readonly recordedAt: Date;
  readonly units: number;
  readonly isAlreadyPaid: boolean;
}

export interface MovementDraft extends Movement {
  readonly item: ItemRef;
  readonly unitCost: number | null;
  readonly previousUnitCost?: number | null;
  readonly isAlreadyPaid?: boolean;
  readonly note?: string | null;
  readonly links: MovementLinks;
  readonly corrects?: CorrectedEntry;
  readonly actorId: number | null;
  readonly recordedAt?: Date;
  readonly countedShipments?: readonly CountedShipment[];
}

export interface CountReach {
  readonly countsEveryLocation: boolean;
  readonly answers?: readonly ShipmentAnswer[] | undefined;
}

export interface RecordedMovement extends MovementDraft {
  readonly isAlreadyPaid: boolean;
  readonly shelfCounts?: number | null;
  readonly id: string;
  readonly productId: string;
  readonly recordedAt: Date;
}

export interface PackagingRef {
  readonly storeId: string;
  readonly packagingId: string;
  readonly name: string;
}

export interface RecordedPackagingMovement extends Omit<RecordedMovement, 'item' | 'productId' | 'countedShipments'> {
  readonly item: PackagingRef;
  readonly productId: null;
}

export type JournalledMovement = RecordedMovement | RecordedPackagingMovement;

export interface ShelfVariant {
  readonly productId: string;
  readonly isCounted: boolean;
}

export interface Shelf {
  variantOf(scope: TenantScope, variantId: string): Promise<ShelfVariant | null>;
  change(scope: TenantScope, variantId: string, change: number): Promise<SellableChange>;
}

export interface VariantStockChange extends SellableChange {
  readonly productId: string;
  readonly variantId: string;
}

export interface StorefrontNews {
  changed(scope: TenantScope, storeId: string, productId: string): Promise<void>;
  stockChanged(scope: TenantScope, storeId: string, changes: readonly VariantStockChange[]): Promise<void>;
}

export type CountedBucket = Exclude<StockBucket, 'carrier'>;

export interface BucketCounts extends Readonly<Record<CountedBucket, number>> {
  readonly lastShelfCounts: LastShelfCounts;
  readonly restartedAt: number;
}

export type CountedPart = 'damaged' | 'every-location' | { readonly locationId: string };

export interface DamagedGoods {
  readonly damagedQty: number;
  readonly mendedAt: readonly UnitsAtPlace[];
}

export interface StockItems {
  has(scope: TenantScope, item: ItemRef): Promise<boolean>;
  countsOf(scope: TenantScope, item: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<BucketCounts | null>;
  countDatesOf(scope: TenantScope, item: Pick<ItemRef, 'storeId' | 'variantId'>): Promise<LastCountDates | null>;
  counted(scope: TenantScope, item: ItemRef, part: CountedPart): Promise<void>;
  changeDamaged(scope: TenantScope, item: ItemRef, change: number): Promise<void>;
  mended(scope: TenantScope, item: ItemRef, mended: UnitsAtPlace): Promise<void>;
}

export interface MovementJournal {
  inTransaction(scope: TenantScope): boolean;
  append(scope: TenantScope, movement: JournalledMovement): Promise<void>;
}

export interface MovementEvents {
  recorded(scope: TenantScope, movement: JournalledMovement): Promise<void>;
}

interface PlacedStore {
  readonly scope: TenantScope;
  readonly storeId: string;
}

export interface PlacedShelf {
  change(store: PlacedStore, variantId: string, locationId: string, change: number): Promise<void>;
}

export interface AnsweredCount {
  readonly shipments: readonly CountedShipment[];
  readonly answers: readonly ShipmentAnswer[];
}

export interface CountBooks {
  booked(scope: TenantScope, typed: MovementDraft, reach: CountReach): Promise<MovementDraft>;
  keepAnswers(scope: TenantScope, item: ItemRef, answered: AnsweredCount): Promise<void>;
}

export interface MovementRecorderPorts {
  readonly basis: CountBooks;
  readonly shelf: Shelf;
  readonly places: PlacedShelf;
  readonly items: Omit<StockItems, 'countDatesOf'>;
  readonly storefront: StorefrontNews;
  readonly journal: MovementJournal;
  readonly events: MovementEvents;
  readonly signals: MovementEvents;
  readonly nextId: () => string;
  readonly now: () => Date;
}

import type { TenantScope } from '@cod/shared';
import type { Movement, StockBucket } from '../movement-types';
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
  /** The corrected parcel end the movement follows. */
  readonly endId?: string | null;
}

export interface MovementDraft extends Movement {
  readonly item: ItemRef;
  readonly unitCost: number | null;
  readonly previousUnitCost?: number | null;
  readonly note?: string | null;
  readonly links: MovementLinks;
  readonly actorId: number | null;
}

export interface RecordedMovement extends MovementDraft {
  readonly id: string;
  readonly productId: string;
  readonly recordedAt: Date;
}

export interface ShelfVariant {
  readonly productId: string;
  readonly isCounted: boolean;
}

export interface Shelf {
  variantOf(scope: TenantScope, variantId: string): Promise<ShelfVariant | null>;
  change(scope: TenantScope, variantId: string, change: number): Promise<SellableChange>;
}

export interface StorefrontNews {
  changed(scope: TenantScope, storeId: string, productId: string): Promise<void>;
}

export type CountedBucket = Exclude<StockBucket, 'carrier'>;

/** How often each bucket of an item was counted; it grows under the stock lock. */
export type BucketCounts = Readonly<Record<CountedBucket, number>>;

export interface StockItems {
  has(scope: TenantScope, item: ItemRef): Promise<boolean>;
  /** Null for a variant that was never counted. */
  countsOf(scope: TenantScope, item: ItemRef): Promise<BucketCounts | null>;
  /** Somebody said how many units the bucket holds. The caller holds the stock lock. */
  counted(scope: TenantScope, item: ItemRef, bucket: CountedBucket): Promise<void>;
  changeDamaged(scope: TenantScope, item: ItemRef, change: number): Promise<void>;
}

export interface MovementJournal {
  inTransaction(scope: TenantScope): boolean;
  append(scope: TenantScope, movement: RecordedMovement): Promise<void>;
}

export interface MovementEvents {
  recorded(scope: TenantScope, movement: RecordedMovement): Promise<void>;
}

export interface MovementRecorderPorts {
  readonly shelf: Shelf;
  readonly items: Omit<StockItems, 'countsOf'>;
  readonly storefront: StorefrontNews;
  readonly journal: MovementJournal;
  readonly events: MovementEvents;
  readonly signals: MovementEvents;
  readonly nextId: () => string;
  readonly now: () => Date;
}

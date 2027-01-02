import type { ActivityAction, TenantScope } from '@cod/shared';
import type { Packaging } from '../packaging/packaging';
import type { PackagingStage } from '../packaging/packaging-stage';
import type { MovementDraft } from './movement-recorder.port';
import type { StockedOrder } from './order-stock.port';
import type { StockCaller, StoreScope } from './stock-desk.port';

export type PackagingMovement = Omit<MovementDraft, 'item' | 'countedShipments'>;

export interface Packagings {
  ofStore(store: StoreScope): Promise<readonly Packaging[]>;
  /** The store's packagings of these ids, locked in id order. */
  lock(store: StoreScope, packagingIds: readonly string[]): Promise<readonly Packaging[]>;
  insert(store: StoreScope, packaging: Packaging): Promise<void>;
  change(store: StoreScope, packagingId: string, change: Partial<Omit<Packaging, 'id'>>): Promise<void>;
}

export interface LinkedProduct {
  readonly id: string;
  readonly name: string;
}

export interface WantedPackaging {
  readonly packagingId: string;
  readonly unitPrice: number | null;
}

export interface PackagingLinks {
  /** The live products linked to each packaging of the store. */
  ofStore(store: StoreScope): Promise<ReadonlyMap<string, readonly LinkedProduct[]>>;
  /** The packagings in use that are linked to what the order's live fulfilments hold, packs included, in id order. */
  forGoodsOf(store: StoreScope, codOrderId: string): Promise<readonly WantedPackaging[]>;
  replace(store: StoreScope, packagingId: string, productIds: readonly string[]): Promise<void>;
}

export interface PackagingUse {
  readonly packagingId: string;
  readonly isWanted: boolean;
  readonly unitCost: number | null;
  readonly journalledStage: PackagingStage;
}

/** How many of a packaging are with parcels on their way, and how many with buyers. */
export interface PackagingAway {
  readonly transit: number;
  readonly delivered: number;
}

export interface PackagingUses {
  /** The order whose goods the fulfilment took; null once it was cancelled. */
  orderSentBy(store: StoreScope, fulfilmentId: string): Promise<string | null>;
  awayOf(store: StoreScope): Promise<ReadonlyMap<string, PackagingAway>>;
  ofOrder(scope: TenantScope, order: StockedOrder): Promise<readonly PackagingUse[]>;
  want(store: StoreScope, codOrderId: string, packagings: readonly WantedPackaging[]): Promise<void>;
  journalled(scope: TenantScope, order: StockedOrder, packagingId: string, stage: PackagingStage): Promise<void>;
}

export interface PackagedProducts {
  /** Whether each is a live product of this very store. */
  areOfStore(store: StoreScope, productIds: readonly string[]): Promise<boolean>;
}

export interface PackagingActivity {
  readonly action: ActivityAction;
  readonly packagingId: string;
  readonly name: string;
  readonly reason?: string;
  readonly changedFields?: readonly string[];
}

export interface PackagingActivityLog {
  recordPackaging(caller: StockCaller, activity: PackagingActivity): Promise<void>;
}

export interface PackagingTelemetry {
  becameLow(store: StoreScope, packaging: Packaging): Promise<void>;
}

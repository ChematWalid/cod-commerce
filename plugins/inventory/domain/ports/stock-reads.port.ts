import type { StockReason, StockStatus, TenantScope } from '@cod/shared';
import type { CountedShipment } from '../count-basis';
import type { InventoryTotals } from '../inventory-totals';
import type { Movement } from '../movement-types';
import type { StockItem, StockLevels } from './stock-desk.port';

export interface StockReach {
  readonly storeIds: readonly string[];
  readonly pricedStoreIds: ReadonlySet<string>;
  readonly placedStoreIds: ReadonlySet<string>;
  readonly packagingStoreIds: ReadonlySet<string>;
}

export interface StockFilter {
  readonly storeIds: readonly string[];
  readonly productId?: string | undefined;
  readonly status?: Exclude<StockStatus, 'at-carrier'>;
  readonly variantIds?: readonly string[];
  readonly search?: string;
}

export interface StockRow extends StockItem, StockLevels {
  readonly storeId: string;
  readonly productId: string;
  readonly title: string;
  readonly name: string;
  readonly sku: string;
  readonly isLow: boolean;
  readonly isOut: boolean;
  readonly isRemoved: boolean;
  readonly hasOtherOptions: boolean;
}

export interface StockStanding {
  readonly lowCount: number;
  readonly outCount: number;
}

export interface PageWindow<Position> {
  readonly after?: Position;
  readonly before?: Position;
  readonly limit: number;
}

export interface StockRows {
  productIds(scope: TenantScope, filter: StockFilter, window: PageWindow<string>): Promise<readonly string[]>;
  ofProducts(scope: TenantScope, filter: StockFilter, productIds: readonly string[]): Promise<readonly StockRow[]>;
  onSaleIn(scope: TenantScope, storeId: string, limit: number): Promise<readonly StockRow[]>;
  standingOf(scope: TenantScope, storeIds: readonly string[]): Promise<StockStanding>;
}

export interface GoodsAtCarriers {
  atCarrierOf(scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
}

export interface StockTotals {
  totalsOf(scope: TenantScope, storeIds: readonly string[]): Promise<InventoryTotals>;
}

export interface HistoryFilter {
  readonly storeIds: readonly string[];
  readonly packagingStoreIds: ReadonlySet<string>;
  readonly productId?: string;
  readonly variantId?: string;
  readonly locationId?: string;
  readonly reasons?: readonly StockReason[];
  readonly direction?: 'in' | 'out';
  readonly from?: Date;
  readonly before?: Date;
}

export interface HistoryEntry extends Movement {
  readonly id: string;
  readonly recordedAt: Date;
  readonly storeId: string;
  readonly productId: string | null;
  readonly variantId: string | null;
  readonly packagingId: string | null;
  readonly itemName: string;
  readonly itemSku: string | null;
  readonly unitCost: number | null;
  readonly previousUnitCost: number | null;
  readonly shelfCounts: number | null;
  readonly correctedUnits: number | null;
  readonly isAlreadyPaid: boolean;
  readonly note: string | null;
  readonly actorId: number | null;
  readonly codOrderId: string | null;
  readonly orderNumber: string | null;
  readonly parcelId: string | null;
  readonly returnId: string | null;
  readonly locationId: string | null;
  readonly closedLocationId: string | null;
  readonly transferId: string | null;
  readonly countedShipments: readonly CountedShipment[] | null;
}

export interface TransferSide {
  readonly transferId: string | null;
  readonly direction: HistoryEntry['direction'];
  readonly locationId: string | null;
  readonly itemName: string;
}

export type EntryPosition = Pick<HistoryEntry, 'id' | 'recordedAt'>;

export interface StockHistory {
  newestFirst(
    scope: TenantScope,
    filter: HistoryFilter,
    window: PageWindow<EntryPosition>,
  ): Promise<readonly HistoryEntry[]>;
  sidesOf(scope: TenantScope, entries: readonly HistoryEntry[]): Promise<readonly TransferSide[]>;
}

export interface OrderNumbers {
  numbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>>;
}

export interface MemberNames {
  namesOf(scope: TenantScope, administratorIds: readonly number[]): Promise<ReadonlyMap<number, string>>;
}

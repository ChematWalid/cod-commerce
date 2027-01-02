import type { TenantScope } from '@cod/shared';
import type { ItemRef } from './movement-recorder.port';
import type { StoreScope } from './stock-desk.port';

export interface StockEntryKey {
  readonly id: string;
  readonly recordedAt: Date;
}

export interface StockEntry extends StockEntryKey, ItemRef {
  readonly quantity: number;
  readonly unitCost: number | null;
  readonly isAlreadyPaid: boolean;
  readonly locationId: string;
  readonly shelfCounts: number;
}

export interface StockEntries {
  find(store: StoreScope, key: StockEntryKey): Promise<StockEntry | null>;
  correctedUnitsOf(
    scope: TenantScope,
    entries: readonly (StockEntryKey & Pick<ItemRef, 'storeId'>)[],
  ): Promise<ReadonlyMap<string, number>>;
}

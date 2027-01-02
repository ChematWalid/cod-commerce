import type { TenantScope } from '@cod/shared';
import type { UnitsBack, UnitsToSettle } from '../missing-units';
import type { StockedOrder } from './order-stock.port';
import type { SettledUnits } from './return-stock.port';
import type { StoreScope } from './stock-desk.port';

export interface MissingGoods extends StockedOrder, UnitsBack {
  readonly id: string;
  readonly returnId: string;
  readonly variantId: string;
  readonly parcelId: string | null;
  readonly journalledLost: number;
}

export interface MissingSettlement extends UnitsToSettle, SettledUnits {
  readonly id: string;
  readonly note: string | null;
  readonly actorId: number | null;
  readonly settledAt: Date;
}

export interface MissingGoodsBook {
  find(store: StoreScope, id: string): Promise<MissingGoods | null>;
  settle(store: StoreScope, goods: MissingGoods, settlement: MissingSettlement): Promise<void>;
}

export interface OpenMissingUnits {
  openUnitsOf(store: StoreScope, variantId: string): Promise<number>;
}

export interface MissingEvents {
  settled(scope: TenantScope, goods: MissingGoods, settlement: MissingSettlement): Promise<void>;
}

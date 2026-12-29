import type { SettlementOutcome, TenantScope } from '@cod/shared';
import type { UnitsAtPlace } from '../locations/placed-units';
import type { StockedOrder } from './order-stock.port';

export interface SettledUnits {
  readonly outcome: SettlementOutcome;
  readonly quantity: number;
  readonly isCounted: boolean;
  readonly journalledLost: number;
  readonly locationId: string | null;
  readonly shelfCounts: number;
  readonly damagedCounts: number;
}

export interface GoodsBack {
  readonly returnId: string;
  readonly variantId: string;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly missingQty: number;
  readonly missingSince: Date | null;
  readonly writtenOffQty: number;
  readonly shelfMoved: number;
  /** What of `shelfMoved` each location gained or gave; empty for a return from before there were locations. */
  readonly shelfPlaces: readonly UnitsAtPlace[];
  readonly damagedMoved: number;
  readonly shelfCounts: number;
  readonly damagedCounts: number;
  readonly settled: readonly SettledUnits[];
}

export type ReturnedGoods = Omit<GoodsBack, 'settled'>;
export type GoodsBackOfOrder = GoodsBack & Pick<StockedOrder, 'codOrderId'>;

export interface GoodsBackBook {
  ofOrder(scope: TenantScope, order: StockedOrder): Promise<readonly GoodsBack[]>;
  ofReturns(scope: TenantScope, storeId: string, returnIds: readonly string[]): Promise<readonly GoodsBackOfOrder[]>;
  reverse(scope: TenantScope, order: StockedOrder, returnId: string, at: Date): Promise<void>;
  add(scope: TenantScope, order: StockedOrder, goods: ReturnedGoods): Promise<void>;
}

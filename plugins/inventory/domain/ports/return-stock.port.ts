import type { TenantScope } from '@cod/shared';
import type { StockedOrder } from './order-stock.port';

export interface GoodsBack {
  readonly returnId: string;
  readonly variantId: string;
  readonly restockedQty: number;
  readonly damagedQty: number;
  readonly missingQty: number;
  readonly missingSince: Date | null;
  readonly writtenOffQty: number;
  readonly shelfMoved: number;
  readonly damagedMoved: number;
  readonly shelfCounts: number;
  readonly damagedCounts: number;
}

export type GoodsBackOfOrder = GoodsBack & Pick<StockedOrder, 'codOrderId'>;

export interface GoodsBackBook {
  ofOrder(scope: TenantScope, order: StockedOrder): Promise<readonly GoodsBack[]>;
  ofReturns(scope: TenantScope, storeId: string, returnIds: readonly string[]): Promise<readonly GoodsBackOfOrder[]>;
  reverse(scope: TenantScope, order: StockedOrder, returnId: string, at: Date): Promise<void>;
  add(scope: TenantScope, order: StockedOrder, goods: GoodsBack): Promise<void>;
}

export interface EventKeys {
  claim(scope: TenantScope, storeId: string, eventKey: string): Promise<boolean>;
}

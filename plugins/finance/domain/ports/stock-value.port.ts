import type { TenantScope } from '@cod/shared';

export interface ValuedStock {
  readonly value: bigint;
  readonly unitsWithoutPrice: number;
}

export interface StockValue {
  inStock(scope: TenantScope): Promise<ValuedStock>;
}

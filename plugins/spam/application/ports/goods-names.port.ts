import type { StoreId, TenantScope } from '@cod/shared';

export interface StoreVariant {
  readonly storeId: StoreId;
  readonly variantId: string;
}

export type GoodsNames = (goods: StoreVariant) => string | null;

export interface GoodsNamesPort {
  namesOf(scope: TenantScope, goods: readonly StoreVariant[]): Promise<GoodsNames>;
}

export const GOODS_NAMES: unique symbol = Symbol('GoodsNamesPort');

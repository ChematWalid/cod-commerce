import type { TenantScope } from '@cod/shared';

export interface UnitsInDoubt {
  readonly variantId: string;
  readonly codOrderId: string;
  readonly orderNumber: string | null;
  readonly units: number;
}

export interface UnitsInDoubtReads {
  ofVariants(
    scope: TenantScope,
    storeIds: readonly string[],
    variantIds: readonly string[],
  ): Promise<readonly UnitsInDoubt[]>;
}

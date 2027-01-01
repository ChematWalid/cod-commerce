import type { TenantScope } from '@cod/shared';

export interface BusinessFees {
  returnFee(scope: TenantScope): Promise<number>;
}

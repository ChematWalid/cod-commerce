import type { TenantScope } from '@cod/shared';

export interface FinanceSettings {
  returnFee(scope: TenantScope): Promise<number>;
  saveReturnFee(tx: TenantScope, returnFee: number): Promise<string>;
  forgetNoFixedCosts(tx: TenantScope): Promise<void>;
}

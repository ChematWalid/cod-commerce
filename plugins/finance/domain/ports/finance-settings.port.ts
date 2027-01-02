import type { TenantScope } from '@cod/shared';

export interface FinanceSettings {
  returnFee(scope: TenantScope): Promise<number>;
  saveReturnFee(tx: TenantScope, returnFee: number): Promise<string>;
  hasNoFixedCosts(scope: TenantScope): Promise<boolean>;
  saveNoFixedCosts(tx: TenantScope, hasNoFixedCosts: boolean): Promise<string>;
  forgetNoFixedCosts(tx: TenantScope): Promise<void>;
}

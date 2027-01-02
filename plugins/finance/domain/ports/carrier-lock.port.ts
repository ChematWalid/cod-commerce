import type { TenantScope } from '@cod/shared';

export interface CarrierLock {
  hold(tx: TenantScope, carrierAccountId: string): Promise<void>;
}

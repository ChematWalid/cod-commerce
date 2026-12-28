import type { DeliveryType, TenantScope } from '@cod/shared';

export interface Carriers {
  exists(scope: TenantScope, carrierAccountId: string): Promise<boolean>;
  returnFeeOf(scope: TenantScope, carrierAccountId: string, deliveryType: DeliveryType): Promise<number | null>;
}

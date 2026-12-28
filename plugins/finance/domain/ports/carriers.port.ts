import type { DeliveryType, TenantScope } from '@cod/shared';

export interface NamedCarrier {
  readonly name: string;
  readonly isDeleted: boolean;
}

export interface Carriers {
  exists(scope: TenantScope, carrierAccountId: string): Promise<boolean>;
  named(scope: TenantScope, carrierAccountId: string): Promise<NamedCarrier | null>;
  returnFeeOf(scope: TenantScope, carrierAccountId: string, deliveryType: DeliveryType): Promise<number | null>;
}

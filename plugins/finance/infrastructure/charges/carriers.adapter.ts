import { CarrierShipments } from '@cod/plugin-carriers';
import type { DeliveryType, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Carriers, NamedCarrier } from '../../domain/ports/carriers.port';

@Injectable()
export class CarriersAdapter implements Carriers {
  constructor(private readonly shipments: CarrierShipments) {}

  async exists(scope: TenantScope, carrierAccountId: string): Promise<boolean> {
    return (await this.named(scope, carrierAccountId)) !== null;
  }

  async named(scope: TenantScope, carrierAccountId: string): Promise<NamedCarrier | null> {
    const account = await this.shipments.of(scope, carrierAccountId);
    return account === null ? null : { name: account.name, isDeleted: account.accountDeleted };
  }

  returnFeeOf(scope: TenantScope, carrierAccountId: string, deliveryType: DeliveryType): Promise<number | null> {
    return this.shipments.returnFeeOf(scope, carrierAccountId, deliveryType);
  }
}

import { CarrierShipments } from '@cod/plugin-carriers';
import type { DeliveryType, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Carriers } from '../../domain/ports/carriers.port';

@Injectable()
export class CarriersAdapter implements Carriers {
  constructor(private readonly shipments: CarrierShipments) {}

  async exists(scope: TenantScope, carrierAccountId: string): Promise<boolean> {
    return (await this.shipments.of(scope, carrierAccountId)) !== null;
  }

  returnFeeOf(scope: TenantScope, carrierAccountId: string, deliveryType: DeliveryType): Promise<number | null> {
    return this.shipments.returnFeeOf(scope, carrierAccountId, deliveryType);
  }
}

import { type CarrierShipment, CarrierShipments } from '@cod/plugin-carriers';
import { CarrierSilence } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { HandMoves } from '../domain/hand-moves';
import type { ParcelAccounts } from '../domain/ports/apply-parcel-event.port';

export type ParcelAccount = CarrierShipment & HandMoves;

@Injectable()
export class ParcelAccountsAdapter implements ParcelAccounts {
  constructor(
    private readonly shipments: CarrierShipments,
    private readonly silence: CarrierSilence,
  ) {}

  async of(scope: TenantScope, accountId: string): Promise<ParcelAccount | null> {
    const shipment = await this.shipments.of(scope, accountId);
    return shipment === null ? null : { ...shipment, silentDays: await this.silentDaysOf(scope, shipment) };
  }

  private async silentDaysOf(scope: TenantScope, { unansweredDays }: CarrierShipment): Promise<number | null> {
    if (unansweredDays === 0) return null;
    return unansweredDays >= (await this.silence.daysOf(scope)) ? unansweredDays : null;
  }
}

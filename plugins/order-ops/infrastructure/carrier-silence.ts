import { CARRIER_SILENCE_DAYS, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TypeOrmOrderSettingsStore } from './order-settings.repository';

/** How many days without news a business waits before its staff may correct an end the carrier told. */
@Injectable()
export class CarrierSilence {
  constructor(private readonly settings: TypeOrmOrderSettingsStore) {}

  async daysOf(scope: TenantScope): Promise<number> {
    return (await this.settings.get(scope)).carrierSilenceDays ?? CARRIER_SILENCE_DAYS.default;
  }
}

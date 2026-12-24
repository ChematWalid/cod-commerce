import {
  CARRIER_ADAPTER_REGISTRAR,
  type CarrierAdapterRegistrar,
  CarriersPlugin,
  connectOnlyAdapter,
} from '@cod/plugin-carriers';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { NOEST_FORM } from './domain/form';

/**
 * NOEST (P5.S6): its accounts can be saved, behind the experimental flag, and no parcel is sent with them until NOEST's
 * own API document is there (user, 2026-12-24; API-SOURCE.md).
 */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin], compatibility: '^3.8.0' })
export class CarrierNoestPlugin implements OnModuleInit {
  constructor(@Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar) {}

  onModuleInit(): void {
    this.registrar.register(connectOnlyAdapter('noest', NOEST_FORM));
  }
}

import {
  CARRIER_ADAPTER_REGISTRAR,
  type CarrierAdapterRegistrar,
  CarriersPlugin,
  connectOnlyAdapter,
} from '@cod/plugin-carriers';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ZIMOU_FORM } from './domain/form';

/** Zimou Express (P5.S7): its accounts can be saved; no parcel is sent until its official API document is there (issue 671). */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin], compatibility: '^3.8.0' })
export class CarrierZimouPlugin implements OnModuleInit {
  constructor(@Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar) {}

  onModuleInit(): void {
    this.registrar.register(connectOnlyAdapter('zimou', ZIMOU_FORM));
  }
}

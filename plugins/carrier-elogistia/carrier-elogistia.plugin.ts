import {
  CARRIER_ADAPTER_REGISTRAR,
  CarrierAdapterKit,
  type CarrierAdapterRegistrar,
  CarriersPlugin,
  seedProblems,
} from '@cod/plugin-carriers';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEM } from './domain/constants';
import { elogistiaAdapterOf } from './infrastructure/elogistia.providers';

/** Elogistia (P5.S7): registers its experimental adapter. */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin], compatibility: '^3.8.0' })
export class CarrierElogistiaPlugin implements OnModuleInit {
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(CarrierAdapterKit) private readonly kit: CarrierAdapterKit,
  ) {}

  onModuleInit(): void {
    this.registrar.register(elogistiaAdapterOf(this.kit));
    seedProblems(SYSTEM);
  }
}

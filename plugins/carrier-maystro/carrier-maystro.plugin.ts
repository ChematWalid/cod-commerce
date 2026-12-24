import {
  CARRIER_ADAPTER_REGISTRAR,
  CarrierAdapterKit,
  type CarrierAdapterRegistrar,
  CarriersPlugin,
  seedProblems,
} from '@cod/plugin-carriers';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEMS } from './domain/systems';
import { maystroAdapterOf } from './infrastructure/maystro.providers';

/** Maystro Delivery (P5.S6): registers one experimental adapter. It takes no webhook, since none is signed. */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin], compatibility: '^3.8.0' })
export class CarrierMaystroPlugin implements OnModuleInit {
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(CarrierAdapterKit) private readonly kit: CarrierAdapterKit,
  ) {}

  onModuleInit(): void {
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      this.registrar.register(maystroAdapterOf(system, settings, this.kit));
      seedProblems(system);
    }
  }
}

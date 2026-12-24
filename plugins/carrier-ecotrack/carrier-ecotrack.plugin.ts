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
import { ecotrackAdapterOf } from './infrastructure/ecotrack.providers';

/** The Ecotrack platform (P5.S5): registers one experimental adapter per company in `data/systems.json`. */
@VendurePlugin({ imports: [PluginCommonModule, CarriersPlugin], compatibility: '^3.8.0' })
export class CarrierEcotrackPlugin implements OnModuleInit {
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(CarrierAdapterKit) private readonly kit: CarrierAdapterKit,
  ) {}

  onModuleInit(): void {
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      this.registrar.register(ecotrackAdapterOf(system, settings, this.kit));
      seedProblems(system);
    }
  }
}

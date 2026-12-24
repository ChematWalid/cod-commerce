import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar, CarriersPlugin } from '@cod/plugin-carriers';
import { GeoPlugin, ProvinceReadService } from '@cod/plugin-geo';
import { FeatureFlags, PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { RateLimiter, RateLimitPlugin } from '@cod/plugin-rate-limit';
import { PlatformStoreLookup, TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEMS } from './domain/systems';
import { ecotrackAdapterOf } from './infrastructure/ecotrack.providers';
import { seedProblems } from './infrastructure/ecotrack.signals';
import { FlagCreateGate } from './infrastructure/flag-create-gate';
import { GeoPlaces } from './infrastructure/geo-places';

/** The Ecotrack platform (P5.S5): registers one experimental adapter per company in `data/systems.json`. */
@VendurePlugin({
  imports: [PluginCommonModule, CarriersPlugin, GeoPlugin, PlatformFlagsPlugin, RateLimitPlugin, TenancyPlugin],
  compatibility: '^3.8.0',
})
export class CarrierEcotrackPlugin implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(ProvinceReadService) private readonly provinces: ProvinceReadService,
    @Inject(RateLimiter) private readonly pace: RateLimiter,
    @Inject(FeatureFlags) private readonly flags: FeatureFlags,
    @Inject(PlatformStoreLookup) private readonly stores: PlatformStoreLookup,
  ) {}

  onModuleInit(): void {
    const ports = {
      places: new GeoPlaces(this.provinces),
      gate: new FlagCreateGate(this.flags, this.stores),
      pace: this.pace,
    };
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      this.registrar.register(ecotrackAdapterOf(system, settings, ports));
      seedProblems(system);
    }
  }
}

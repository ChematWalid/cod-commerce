import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar, CarriersPlugin } from '@cod/plugin-carriers';
import { GeoPlugin, ProvinceReadService } from '@cod/plugin-geo';
import { FeatureFlags, PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { RateLimiter, RateLimitPlugin } from '@cod/plugin-rate-limit';
import { PlatformStoreLookup, TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEMS } from './domain/systems';
import { FlagCreateGate } from './infrastructure/flag-create-gate';
import { GeoPlaces } from './infrastructure/geo-places';
import { yalidineAdapterOf } from './infrastructure/yalidine.providers';
import { seedProblems } from './infrastructure/yalidine.signals';

/** The Yalidine platform (P5.S4): registers one experimental adapter per company listed in `data/systems.json`. */
@VendurePlugin({
  imports: [PluginCommonModule, CarriersPlugin, GeoPlugin, PlatformFlagsPlugin, RateLimitPlugin, TenancyPlugin],
  compatibility: '^3.8.0',
})
export class CarrierYalidinePlugin implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(ProvinceReadService) private readonly provinces: ProvinceReadService,
    @Inject(RateLimiter) private readonly pace: RateLimiter,
    @Inject(FeatureFlags) private readonly flags: FeatureFlags,
    @Inject(PlatformStoreLookup) private readonly stores: PlatformStoreLookup,
  ) {}

  onModuleInit(): void {
    const places = new GeoPlaces(this.provinces);
    const gate = new FlagCreateGate(this.flags, this.stores);
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      this.registrar.register(yalidineAdapterOf(system, settings, { places, gate, pace: this.pace }));
      seedProblems(system);
    }
  }
}

import {
  CARRIER_ADAPTER_REGISTRAR,
  type CarrierAdapterRegistrar,
  CarrierAccounts,
  CarriersPlugin,
  CarrierWorkerScopes,
  ParcelTakeoverService,
} from '@cod/plugin-carriers';
import { GeoPlugin, ProvinceReadService } from '@cod/plugin-geo';
import { FeatureFlags, PlatformFlagsPlugin } from '@cod/plugin-platform-flags';
import { InboundWebhookHandlerRegistry, PlatformWebhooksPlugin } from '@cod/plugin-platform-webhooks';
import { RateLimiter, RateLimitPlugin } from '@cod/plugin-rate-limit';
import { PlatformStoreLookup, TenancyPlugin } from '@cod/plugin-tenancy';
import { CarrierEventsService, TrackingPlugin } from '@cod/plugin-tracking';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEMS } from './domain/systems';
import { FlagCreateGate } from './infrastructure/flag-create-gate';
import { GeoPlaces } from './infrastructure/geo-places';
import { yalidineAdapterOf } from './infrastructure/yalidine.providers';
import { YalidineWebhookHandler } from './infrastructure/yalidine-webhook.handler';
import { seedProblems } from './infrastructure/yalidine.signals';

/** The Yalidine platform (P5.S4): registers one experimental adapter and its webhook per company in `data/systems.json`. */
@VendurePlugin({
  imports: [
    PluginCommonModule,
    CarriersPlugin,
    GeoPlugin,
    PlatformFlagsPlugin,
    RateLimitPlugin,
    TenancyPlugin,
    PlatformWebhooksPlugin,
    TrackingPlugin,
  ],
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
    @Inject(InboundWebhookHandlerRegistry) private readonly webhooks: InboundWebhookHandlerRegistry,
    @Inject(CarrierAccounts) private readonly accounts: CarrierAccounts,
    @Inject(CarrierWorkerScopes) private readonly scopes: CarrierWorkerScopes,
    @Inject(CarrierEventsService) private readonly events: CarrierEventsService,
    @Inject(ParcelTakeoverService) private readonly takeover: ParcelTakeoverService,
  ) {}

  onModuleInit(): void {
    const places = new GeoPlaces(this.provinces);
    const gate = new FlagCreateGate(this.flags, this.stores);
    const { accounts, scopes, events, takeover } = this;
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      const adapter = yalidineAdapterOf(system, settings, { places, gate, pace: this.pace });
      this.registrar.register(adapter);
      this.webhooks.register(new YalidineWebhookHandler({ adapter, accounts, scopes, events, takeover }));
      seedProblems(system);
    }
  }
}

import {
  CARRIER_ADAPTER_REGISTRAR,
  CarrierAccounts,
  CarrierAdapterKit,
  type CarrierAdapterRegistrar,
  CarriersPlugin,
  CarrierWorkerScopes,
  ParcelTakeoverService,
  seedProblems,
  SignedWebhookHandler,
} from '@cod/plugin-carriers';
import { InboundWebhookHandlerRegistry, PlatformWebhooksPlugin } from '@cod/plugin-platform-webhooks';
import { CarrierEventsService, TrackingPlugin } from '@cod/plugin-tracking';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SYSTEMS } from './domain/systems';
import { zrAdapterOf, zrWebhooksOf } from './infrastructure/zr.providers';

/** ZR Express (P5.S6): registers its experimental adapter and its webhook, from `data/systems.json`. */
@VendurePlugin({
  imports: [PluginCommonModule, CarriersPlugin, PlatformWebhooksPlugin, TrackingPlugin],
  compatibility: '^3.8.0',
})
export class CarrierZrPlugin implements OnModuleInit {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly registrar: CarrierAdapterRegistrar,
    @Inject(CarrierAdapterKit) private readonly kit: CarrierAdapterKit,
    @Inject(InboundWebhookHandlerRegistry) private readonly webhooks: InboundWebhookHandlerRegistry,
    @Inject(CarrierAccounts) private readonly accounts: CarrierAccounts,
    @Inject(CarrierWorkerScopes) private readonly scopes: CarrierWorkerScopes,
    @Inject(CarrierEventsService) private readonly events: CarrierEventsService,
    @Inject(ParcelTakeoverService) private readonly takeover: ParcelTakeoverService,
  ) {}

  onModuleInit(): void {
    const { kit, accounts, scopes, events, takeover } = this;
    for (const [system, settings] of Object.entries(SYSTEMS)) {
      const adapter = zrAdapterOf(system, settings, kit);
      this.registrar.register(adapter);
      this.webhooks.register(
        new SignedWebhookHandler(zrWebhooksOf(adapter), { adapter, accounts, scopes, events, takeover }),
      );
      seedProblems(system);
    }
  }
}

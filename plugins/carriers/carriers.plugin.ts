import { PlatformSecretsPlugin, TenantSecretProviderRegistry } from '@cod/plugin-platform-secrets';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TeamPlugin } from '@cod/plugin-team';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type MiddlewareConsumer, type NestModule, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { CarrierAccountsController } from './api/accounts.controller';
import { CarriersTranslations } from './api/carriers-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { CARRIER_ADAPTER_REGISTRAR, type CarrierAdapterRegistrar } from './application/adapter-registry';
import { CARRIER_SECRET_PROVIDER, CARRIER_SECRET_REF_PATTERN } from './domain/secret-ref';
import { CARRIER_ACCOUNT_PROVIDERS } from './infrastructure/carrier-accounts.providers';
import { CarrierAccounts } from './infrastructure/carrier-accounts';
import { CARRIERS_ENTITIES } from './infrastructure/carriers-entities';
import { DispatchBatchRepository } from './infrastructure/dispatch-batch.repository';
import { ParcelRepository } from './infrastructure/parcel.repository';
import { PRIVATE_COURIER } from './infrastructure/private-courier/private-courier.adapter';

/** Every REST controller of carriers. */
export const CARRIERS_REST_CONTROLLERS = [CarrierAccountsController];

/**
 * Carriers (P5.S1): the delivery companies a business connected and the parcels it handed them (D5100). This module
 * only wires the layers. Carrier plugins import it and register their adapters in `onModuleInit` (D5101).
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformSecretsPlugin, TeamPlugin, RateLimitPlugin],
  entities: CARRIERS_ENTITIES,
  providers: [...CARRIER_ACCOUNT_PROVIDERS, DispatchBatchRepository, ParcelRepository, CarriersTranslations],
  controllers: CARRIERS_REST_CONTROLLERS,
  exports: [CARRIER_ADAPTER_REGISTRAR, CarrierAccounts],
  compatibility: '^3.8.0',
})
export class CarriersPlugin implements NestModule, OnModuleInit {
  constructor(
    @Inject(TenantSecretProviderRegistry) private readonly secretProviders: TenantSecretProviderRegistry,
    @Inject(CARRIER_ADAPTER_REGISTRAR) private readonly adapters: CarrierAdapterRegistrar,
  ) {}

  /**
   * Carrier credentials are `internal`: only the account routes reach them, behind their own permissions (M7). The
   * private courier is the one adapter that needs no plugin of its own.
   */
  onModuleInit(): void {
    this.secretProviders.register({
      provider: CARRIER_SECRET_PROVIDER,
      refPattern: CARRIER_SECRET_REF_PATTERN,
      internal: true,
    });
    this.adapters.register(PRIVATE_COURIER);
  }

  /** REST refusals are translated, like GraphQL ones. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CARRIERS_REST_CONTROLLERS);
  }
}

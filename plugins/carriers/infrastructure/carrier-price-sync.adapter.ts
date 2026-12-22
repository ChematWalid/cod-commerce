import {
  CARRIER_PRICE_SYNC_REGISTRAR,
  type CarrierPriceSyncPort,
  type CarrierPriceSyncRegistrar,
  type DeliveryStoreScope,
  type OperationContext,
} from '@cod/plugin-delivery-pricing';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { CarrierRate, Snowflake } from '@cod/shared';
import type { OnApplicationBootstrap, Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { answerWithin, type CallSettings } from '../application/answer-within';
import { PRICE_SYNC_TIMEOUT_MS } from '../domain/constants';
import { CarrierAccounts } from './carrier-accounts';
import { guardedCarrierHttp } from './guarded-carrier-http';

/**
 * Delivery-pricing's one {@link CarrierPriceSyncPort} (D5116): it routes a fee group's carrier to that account's
 * adapter. It reveals the credentials, so a price sync runs in a worker, never in a request handler.
 */
export class RegisteredCarrierPrices implements CarrierPriceSyncPort, OnApplicationBootstrap {
  constructor(
    private readonly accounts: Pick<CarrierAccounts, 'forCall'>,
    private readonly adapters: CarrierAdapterRegistry,
    private readonly registrar: CarrierPriceSyncRegistrar,
    private readonly settings: CallSettings,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  /**
   * What the carrier of account `carrierId` answers; null when the group has none, the business has no such live
   * account, or the carrier gives no prices.
   *
   * @throws the adapter's typed `Carrier*Error`, or `CarrierNoAnswerError` when the time is up.
   */
  async ratesFor(
    ctx: OperationContext,
    { businessId }: DeliveryStoreScope,
    carrierId: Snowflake | null,
  ): Promise<readonly CarrierRate[] | null> {
    if (carrierId === null) return null;
    const scope = new RequestTenantScope(ctx as unknown as RequestContext, businessId);
    const account = await this.accounts.forCall(scope, carrierId);
    if (account === null) return null;
    const adapter = this.adapters.find(account.system);
    return answerWithin(this.settings, (call) => adapter?.syncPrices?.(account, call) ?? Promise.resolve(null));
  }
}

/** {@link RegisteredCarrierPrices} with its time limit. */
export const CARRIER_PRICE_SYNC_PROVIDER: Provider = {
  provide: RegisteredCarrierPrices,
  useFactory: (accounts: CarrierAccounts, adapters: CarrierAdapterRegistry, registrar: CarrierPriceSyncRegistrar) =>
    new RegisteredCarrierPrices(accounts, adapters, registrar, {
      timeoutMs: PRICE_SYNC_TIMEOUT_MS,
      httpOf: guardedCarrierHttp,
    }),
  inject: [CarrierAccounts, CarrierAdapterRegistry, CARRIER_PRICE_SYNC_REGISTRAR],
};

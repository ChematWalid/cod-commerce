import {
  CARRIER_PRICE_SYNC_REGISTRAR,
  type CarrierPriceSyncPort,
  type CarrierPriceSyncRegistrar,
  type DeliveryStoreScope,
  type OperationContext,
} from '@cod/plugin-delivery-pricing';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import {
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  type CarrierRate,
  type Snowflake,
} from '@cod/shared';
import type { OnApplicationBootstrap, Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type CarrierCallFailure, CarrierCalls } from '../application/carrier-calls';
import { CarrierAccountRepository } from './carrier-account.repository';

type PlainFailure = Exclude<CarrierCallFailure['kind'], 'rate_limited' | 'bucket_empty'>;

/** The typed error of each failure without a delay; null when there is nothing to sync. */
const ERROR_OF: Readonly<Record<PlainFailure, (new () => Error) | null>> = {
  account_missing: null,
  business_suspended: null,
  auth: CarrierAuthError,
  credentials_unreadable: CarrierAuthError,
  no_answer: CarrierNoAnswerError,
  unavailable: CarrierUnavailableError,
  breaker_open: CarrierUnavailableError,
  account_changed: CarrierUnavailableError,
};

/**
 * Delivery-pricing's one {@link CarrierPriceSyncPort} (D5116): it asks a fee group's carrier through the one guarded
 * call, so the account's rate limit, breaker and suspension apply. A price sync runs in a worker, never in a request
 * handler, and outside any transaction.
 */
export class RegisteredCarrierPrices implements CarrierPriceSyncPort, OnApplicationBootstrap {
  constructor(
    private readonly calls: Pick<CarrierCalls, 'call'>,
    private readonly registrar: CarrierPriceSyncRegistrar,
    private readonly accounts: Pick<CarrierAccountRepository, 'share'>,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  /**
   * What the carrier of account `carrierId` answers; null when the group has none, the business has no such live
   * account or is suspended, or the carrier gives no prices.
   *
   * @throws the typed `Carrier*Error` of a call that failed.
   */
  async ratesFor(
    ctx: OperationContext,
    { businessId }: DeliveryStoreScope,
    carrierId: Snowflake | null,
  ): Promise<readonly CarrierRate[] | null> {
    if (carrierId === null) return null;
    const scope = new RequestTenantScope(ctx as unknown as RequestContext, businessId);
    const result = await this.calls.call(
      scope,
      carrierId,
      (adapter, account, call) => adapter.syncPrices?.(account, call) ?? Promise.resolve(null),
    );
    if (result.ok) return result.value;
    const { failure } = result;
    if ('retryAfterSeconds' in failure) throw new CarrierRateLimitedError(failure.retryAfterSeconds);
    const TypedError = ERROR_OF[failure.kind];
    if (TypedError === null) return null;
    throw new TypedError();
  }

  /** Whether a fee group may name the account; a yes holds it for the save's transaction, so a delete waits (issue 622). */
  holdsAccount(ctx: OperationContext, { businessId }: DeliveryStoreScope, carrierId: Snowflake): Promise<boolean> {
    return this.accounts.share(new RequestTenantScope(ctx as unknown as RequestContext, businessId), carrierId);
  }
}

/** {@link RegisteredCarrierPrices} on the guarded call. */
export const CARRIER_PRICE_SYNC_PROVIDER: Provider = {
  provide: RegisteredCarrierPrices,
  useFactory: (calls: CarrierCalls, registrar: CarrierPriceSyncRegistrar, accounts: CarrierAccountRepository) =>
    new RegisteredCarrierPrices(calls, registrar, accounts),
  inject: [CarrierCalls, CARRIER_PRICE_SYNC_REGISTRAR, CarrierAccountRepository],
};

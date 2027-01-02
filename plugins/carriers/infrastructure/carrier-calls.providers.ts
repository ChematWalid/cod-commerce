import { CircuitBreaker } from '@cod/plugin-platform-jobs';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { asOperationContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierCalls } from '../application/carrier-calls';
import { CARRIER_CALL_TIMEOUT_MS } from '../domain/constants';
import { CarrierAccountRepository } from './carrier-account.repository';
import { CarrierAccounts } from './carrier-accounts';
import { carrierSignals } from './carriers.signals';
import { guardedCarrierHttp } from './guarded-carrier-http';
import { contextOf } from './scope-context';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

/** {@link CarrierCalls} over the accounts, the rate limiter, the breaker and the guarded client. */
export const CARRIER_CALLS_PROVIDER: Provider = {
  provide: CarrierCalls,
  // eslint-disable-next-line max-params -- wiring: one argument per dependency the use case holds
  useFactory: (
    adapters: CarrierAdapterRegistry,
    directory: BusinessStoreDirectory,
    accounts: CarrierAccounts,
    store: CarrierAccountRepository,
    transactions: TenantScopedTransactions,
    limiter: RateLimiter,
    breaker: CircuitBreaker,
  ) =>
    new CarrierCalls({
      adapters,
      businesses: {
        isActive: (scope) => directory.isActiveBusiness(asOperationContext(contextOf(scope)), scope.businessId),
      },
      accounts,
      store,
      transactions,
      limiter,
      breaker,
      signals: carrierSignals,
      settings: { timeoutMs: CARRIER_CALL_TIMEOUT_MS, httpOf: guardedCarrierHttp },
      now: () => new Date(),
    }),
  inject: [
    CarrierAdapterRegistry,
    BusinessStoreDirectory,
    CarrierAccounts,
    CarrierAccountRepository,
    TenantScopedTransactions,
    RateLimiter,
    CircuitBreaker,
  ],
};

import { CircuitBreaker } from '@cod/plugin-platform-jobs';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { asOperationContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierCalls } from '../application/carrier-calls';
import { CARRIER_CALL_TIMEOUT_MS } from '../domain/constants';
import type { CarrierCallSignals } from '../domain/ports/carrier-call.port';
import { CarrierAccountRepository } from './carrier-account.repository';
import { CarrierAccounts } from './carrier-accounts';
import { guardedCarrierHttp } from './guarded-carrier-http';
import { contextOf } from './scope-context';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

const LOG_CONTEXT = 'Carriers';

/** A faulted call as a JSON log line: ids and a class name only. */
const signals: CarrierCallSignals = {
  callFaulted: (fault) => {
    Logger.error(JSON.stringify({ event: 'carriers.call.faulted', ...fault }), LOG_CONTEXT);
  },
};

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
      signals,
      settings: { timeoutMs: CARRIER_CALL_TIMEOUT_MS, httpOf: guardedCarrierHttp },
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

import { StoreCarrierDefaults } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { AccountViewsService } from '../application/account-views.service';
import { CarrierAccountsService } from '../application/accounts.service';
import {
  CARRIER_ADAPTER_REGISTRAR,
  type CarrierAdapterRegistrar,
  CarrierAdapterRegistry,
} from '../application/adapter-registry';
import { CarrierCatalogueService } from '../application/catalogue.service';
import { CredentialCheck } from '../application/credential-check';
import { EVERY_STORE_GATE } from '../application/gates';
import { CARRIER_CATALOGUE } from '../domain/catalogue';
import { CREDENTIAL_CHECK_TIMEOUT_MS } from '../domain/constants';
import { TenantAccountSecrets } from './account-secrets.adapter';
import { CarrierAccountUsage } from './account-usage';
import { CarrierAccountDirectory } from './carrier-account-directory';
import { CarrierAccountRepository } from './carrier-account.repository';
import { CarrierAccounts } from './carrier-accounts';
import { CarrierProductRepository } from './carrier-product.repository';
import { CarrierShipments } from './carrier-shipments';
import { CarrierActivityAdapter } from './carrier-activity.adapter';
import { credentialCheckSignals } from './credential-check.signals';
import { TenancyEveryStoreGate } from './every-store.gate';
import { FlagExperimentalGate } from './flag-experimental-gate';
import { carrierSignals } from './carriers.signals';
import { guardedCarrierHttp } from './guarded-carrier-http';
import { TeamCarrierMembers } from './team-carrier-members.adapter';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

/** The adapter registry, and the register-only view carrier plugins receive. */
const REGISTRY_PROVIDERS: Provider[] = [
  { provide: CarrierAdapterRegistry, useFactory: () => new CarrierAdapterRegistry(CARRIER_CATALOGUE) },
  {
    provide: CARRIER_ADAPTER_REGISTRAR,
    useFactory: (registry: CarrierAdapterRegistry): CarrierAdapterRegistrar => ({
      register: (adapter) => {
        registry.register(adapter);
      },
    }),
    inject: [CarrierAdapterRegistry],
  },
  {
    provide: CarrierCatalogueService,
    useFactory: (registry: CarrierAdapterRegistry, experimental: FlagExperimentalGate) =>
      new CarrierCatalogueService(CARRIER_CATALOGUE, registry, experimental),
    inject: [CarrierAdapterRegistry, FlagExperimentalGate],
  },
];

const ACCOUNTS_SERVICE: Provider = {
  provide: CarrierAccountsService,
  useFactory: (
    ...[adapters, transactions, accounts, secrets, products, members, usage, storeDefaults, activity, experimental]: [
      CarrierAdapterRegistry,
      TenantScopedTransactions,
      CarrierAccountRepository,
      TenantAccountSecrets,
      CarrierProductRepository,
      TeamCarrierMembers,
      CarrierAccountUsage,
      StoreCarrierDefaults,
      CarrierActivityAdapter,
      FlagExperimentalGate,
    ]
  ) =>
    new CarrierAccountsService({
      adapters,
      check: new CredentialCheck(credentialCheckSignals, {
        timeoutMs: CREDENTIAL_CHECK_TIMEOUT_MS,
        httpOf: guardedCarrierHttp,
      }),
      transactions,
      accounts,
      secrets,
      products,
      members,
      usage,
      storeDefaults,
      activity,
      signals: carrierSignals,
      experimental,
    }),
  inject: [
    CarrierAdapterRegistry,
    TenantScopedTransactions,
    CarrierAccountRepository,
    TenantAccountSecrets,
    CarrierProductRepository,
    TeamCarrierMembers,
    CarrierAccountUsage,
    StoreCarrierDefaults,
    CarrierActivityAdapter,
    FlagExperimentalGate,
  ],
};

/** The catalogue and account use cases over their adapters (D5101 to D5106). */
export const CARRIER_ACCOUNT_PROVIDERS: Provider[] = [
  ...REGISTRY_PROVIDERS,
  CarrierAccountRepository,
  CarrierProductRepository,
  CarrierAccountDirectory,
  CarrierAccounts,
  CarrierShipments,
  CarrierAccountUsage,
  CarrierActivityAdapter,
  FlagExperimentalGate,
  TeamCarrierMembers,
  TenantAccountSecrets,
  TenantScopedTransactions,
  { provide: EVERY_STORE_GATE, useClass: TenancyEveryStoreGate },
  ACCOUNTS_SERVICE,
  {
    provide: AccountViewsService,
    useFactory: (
      adapters: CarrierAdapterRegistry,
      accounts: CarrierAccountRepository,
      secrets: TenantAccountSecrets,
      members: TeamCarrierMembers,
    ) => new AccountViewsService({ adapters, accounts, secrets, members }),
    inject: [CarrierAdapterRegistry, CarrierAccountRepository, TenantAccountSecrets, TeamCarrierMembers],
  },
];

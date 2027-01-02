import { CarriersPlugin } from '@cod/plugin-carriers';
import { CatalogPlugin } from '@cod/plugin-catalog';
import { InventoryPlugin } from '@cod/plugin-inventory';
import { OrderIntakePlugin } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { ReturnsPlugin } from '@cod/plugin-returns';
import { TeamPlugin } from '@cod/plugin-team';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { TrackingPlugin } from '@cod/plugin-tracking';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ChargesController } from './api/charges/charges.controller';
import { CollectionPreviewController } from './api/collections/collection-preview.controller';
import { CollectionsController } from './api/collections/collections.controller';
import { AdSpendController } from './api/costs/ad-spend.controller';
import { CostProductsController } from './api/costs/cost-products.controller';
import { ExchangeRatesController } from './api/costs/exchange-rates.controller';
import { ExpenseEntriesController } from './api/costs/expense-entries.controller';
import { ExpensesController } from './api/costs/expenses.controller';
import { FixedCostsController } from './api/costs/fixed-costs.controller';
import { SalariesController } from './api/costs/salaries.controller';
import { CompensationsController } from './api/dues/compensations.controller';
import { RefundsController } from './api/dues/refunds.controller';
import { FinanceSettingsController } from './api/finance-settings.controller';
import { FinanceDesk } from './api/finance-desk';
import { FinanceGate } from './api/finance-gate';
import { FinanceTranslations } from './api/finance-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { OutlookController } from './api/outlook/outlook.controller';
import { TransactionsController } from './api/wallets/transactions.controller';
import { WalletsController } from './api/wallets/wallets.controller';
import { ExpenseNames } from './domain/ports/expense-names.port';
import { FixedCosts } from './domain/ports/fixed-costs.port';
import { FINANCE_KEYS } from './domain/ports/keys.port';
import { LEDGER } from './domain/ports/ledger.port';
import { OwedRefunds } from './domain/ports/owed-refunds.port';
import { WALLETS } from './domain/ports/wallets.port';
import { CarrierChargeEntryEntity } from './infrastructure/charges/carrier-charge-entry.entity';
import { CHARGE_PROVIDERS } from './infrastructure/charges/charge.providers';
import { CarrierCollectionDifferenceEntity } from './infrastructure/collections/carrier-collection-difference.entity';
import { CarrierCollectionOrderEntity } from './infrastructure/collections/carrier-collection-order.entity';
import { CarrierCollectionEntity } from './infrastructure/collections/carrier-collection.entity';
import { COLLECTION_PROVIDERS } from './infrastructure/collections/collection.providers';
import { AdSpendEntity } from './infrastructure/costs/ad-spend.entity';
import { COST_PROVIDERS } from './infrastructure/costs/cost.providers';
import { ExchangeRateEntity } from './infrastructure/costs/exchange-rate.entity';
import { ExpenseAmountEntity } from './infrastructure/costs/expense-amount.entity';
import { ExpenseChangeEntity } from './infrastructure/costs/expense-change.entity';
import { ExpenseEntryEntity } from './infrastructure/costs/expense-entry.entity';
import { ExpenseEntity } from './infrastructure/costs/expense.entity';
import { configureExpensesProcessDue } from './infrastructure/costs/expenses-process-due.task';
import { DUE_PROVIDERS } from './infrastructure/dues/due.providers';
import { FinanceDueEntryEntity } from './infrastructure/dues/finance-due-entry.entity';
import { FinanceDueEntity } from './infrastructure/dues/finance-due.entity';
import { FinanceKeyEntity } from './infrastructure/finance-key.entity';
import { FinanceKeyRepository } from './infrastructure/finance-key.repository';
import { FinanceSettingsEntity } from './infrastructure/finance-settings.entity';
import { FinanceSettingsRepository } from './infrastructure/finance-settings.repository';
import { FinanceSignals } from './infrastructure/finance.signals';
import { MEMBER_NAMES_PROVIDERS } from './infrastructure/member-names.providers';
import { OUTLOOK_PROVIDERS } from './infrastructure/outlook/outlook.providers';
import { FinancePartitions } from './infrastructure/partitions-bootstrap';
import { StoresAdapter } from './infrastructure/stores.adapter';
import { LedgerRepository } from './infrastructure/wallets/ledger.repository';
import { STOCK_PURCHASE_PROVIDERS } from './infrastructure/wallets/stock-purchase.providers';
import { WALLET_DESK_PROVIDERS } from './infrastructure/wallets/wallet-desk.providers';
import { WalletTransactionEntity } from './infrastructure/wallets/wallet-transaction.entity';
import { WalletEntity } from './infrastructure/wallets/wallet.entity';
import { WalletRepository } from './infrastructure/wallets/wallet.repository';

const CONTROLLERS = [
  WalletsController,
  TransactionsController,
  ChargesController,
  CollectionPreviewController,
  CollectionsController,
  RefundsController,
  CompensationsController,
  OutlookController,
  FinanceSettingsController,
  CostProductsController,
  ExpensesController,
  FixedCostsController,
  ExpenseEntriesController,
  SalariesController,
  AdSpendController,
  ExchangeRatesController,
];

@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    CatalogPlugin,
    OrderIntakePlugin,
    CarriersPlugin,
    TeamPlugin,
    TrackingPlugin,
    InventoryPlugin,
    ReturnsPlugin,
  ],
  entities: [
    WalletEntity,
    WalletTransactionEntity,
    FinanceKeyEntity,
    CarrierChargeEntryEntity,
    FinanceSettingsEntity,
    CarrierCollectionEntity,
    CarrierCollectionDifferenceEntity,
    CarrierCollectionOrderEntity,
    FinanceDueEntity,
    FinanceDueEntryEntity,
    ExpenseEntity,
    ExpenseAmountEntity,
    ExpenseChangeEntity,
    ExpenseEntryEntity,
    AdSpendEntity,
    ExchangeRateEntity,
  ],
  providers: [
    FinancePartitions,
    FinanceSignals,
    FinanceTranslations,
    FinanceGate,
    FinanceDesk,
    { provide: WALLETS, useClass: WalletRepository },
    { provide: LEDGER, useClass: LedgerRepository },
    { provide: FINANCE_KEYS, useClass: FinanceKeyRepository },
    ...WALLET_DESK_PROVIDERS,
    ...STOCK_PURCHASE_PROVIDERS,
    ...CHARGE_PROVIDERS,
    ...COLLECTION_PROVIDERS,
    ...DUE_PROVIDERS,
    ...OUTLOOK_PROVIDERS,
    ...COST_PROVIDERS,
    ...MEMBER_NAMES_PROVIDERS,
  ],
  controllers: CONTROLLERS,
  configuration: configureExpensesProcessDue,
  dashboard: './dashboard/index.tsx',
  exports: [FinanceSettingsRepository, FinanceGate, FinanceDesk, ExpenseNames, FixedCosts, OwedRefunds, StoresAdapter],
  compatibility: '^3.8.0',
})
export class FinancePlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CONTROLLERS);
  }
}

import { CarriersPlugin } from '@cod/plugin-carriers';
import { InventoryPlugin } from '@cod/plugin-inventory';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ChargesController } from './api/charges/charges.controller';
import { FinanceSettingsController } from './api/finance-settings.controller';
import { FinanceDesk } from './api/finance-desk';
import { FinanceGate } from './api/finance-gate';
import { FinanceTranslations } from './api/finance-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { TransactionsController } from './api/wallets/transactions.controller';
import { WalletsController } from './api/wallets/wallets.controller';
import { FINANCE_KEYS } from './domain/ports/keys.port';
import { LEDGER } from './domain/ports/ledger.port';
import { WALLETS } from './domain/ports/wallets.port';
import { CarrierChargeEntryEntity } from './infrastructure/charges/carrier-charge-entry.entity';
import { CHARGE_PROVIDERS } from './infrastructure/charges/charge.providers';
import { FinanceKeyEntity } from './infrastructure/finance-key.entity';
import { FinanceKeyRepository } from './infrastructure/finance-key.repository';
import { FinanceSettingsEntity } from './infrastructure/finance-settings.entity';
import { FinanceSignals } from './infrastructure/finance.signals';
import { FinancePartitions } from './infrastructure/partitions-bootstrap';
import { LedgerRepository } from './infrastructure/wallets/ledger.repository';
import { STOCK_PURCHASE_PROVIDERS } from './infrastructure/wallets/stock-purchase.providers';
import { WALLET_DESK_PROVIDERS } from './infrastructure/wallets/wallet-desk.providers';
import { WalletTransactionEntity } from './infrastructure/wallets/wallet-transaction.entity';
import { WalletEntity } from './infrastructure/wallets/wallet.entity';
import { WalletRepository } from './infrastructure/wallets/wallet.repository';

const CONTROLLERS = [WalletsController, TransactionsController, ChargesController, FinanceSettingsController];

@VendurePlugin({
  imports: [
    PluginCommonModule,
    TenancyPlugin,
    RateLimitPlugin,
    PlatformPartitionsPlugin,
    PlatformOutboxPlugin,
    CarriersPlugin,
    InventoryPlugin,
  ],
  entities: [WalletEntity, WalletTransactionEntity, FinanceKeyEntity, CarrierChargeEntryEntity, FinanceSettingsEntity],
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
  ],
  controllers: CONTROLLERS,
  compatibility: '^3.8.0',
})
export class FinancePlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CONTROLLERS);
  }
}

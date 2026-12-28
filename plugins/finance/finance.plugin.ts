import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { FinanceDesk } from './api/finance-desk';
import { FinanceGate } from './api/finance-gate';
import { FinanceTranslations } from './api/finance-translations';
import { RestI18nMiddleware } from './api/rest-i18n.middleware';
import { TransactionsController } from './api/wallets/transactions.controller';
import { WalletsController } from './api/wallets/wallets.controller';
import { FINANCE_KEYS } from './domain/ports/keys.port';
import { LEDGER } from './domain/ports/ledger.port';
import { WALLETS } from './domain/ports/wallets.port';
import { FinanceKeyEntity } from './infrastructure/finance-key.entity';
import { FinanceKeyRepository } from './infrastructure/finance-key.repository';
import { FinanceSignals } from './infrastructure/finance.signals';
import { FinancePartitions } from './infrastructure/partitions-bootstrap';
import { LedgerRepository } from './infrastructure/wallets/ledger.repository';
import { WALLET_DESK_PROVIDERS } from './infrastructure/wallets/wallet-desk.providers';
import { WalletTransactionEntity } from './infrastructure/wallets/wallet-transaction.entity';
import { WalletEntity } from './infrastructure/wallets/wallet.entity';
import { WalletRepository } from './infrastructure/wallets/wallet.repository';

const CONTROLLERS = [WalletsController, TransactionsController];

@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, RateLimitPlugin, PlatformPartitionsPlugin],
  entities: [WalletEntity, WalletTransactionEntity, FinanceKeyEntity],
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
  ],
  controllers: CONTROLLERS,
  compatibility: '^3.8.0',
})
export class FinancePlugin implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RestI18nMiddleware).forRoutes(...CONTROLLERS);
  }
}

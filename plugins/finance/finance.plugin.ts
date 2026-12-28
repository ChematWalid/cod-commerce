import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { FINANCE_KEYS } from './domain/ports/keys.port';
import { LEDGER } from './domain/ports/ledger.port';
import { WALLETS } from './domain/ports/wallets.port';
import { FinanceKeyEntity } from './infrastructure/finance-key.entity';
import { FinanceKeyRepository } from './infrastructure/finance-key.repository';
import { FinanceSignals } from './infrastructure/finance.signals';
import { FinancePartitions } from './infrastructure/partitions-bootstrap';
import { LedgerRepository } from './infrastructure/wallets/ledger.repository';
import { WalletTransactionEntity } from './infrastructure/wallets/wallet-transaction.entity';
import { WalletEntity } from './infrastructure/wallets/wallet.entity';
import { WalletRepository } from './infrastructure/wallets/wallet.repository';

@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformPartitionsPlugin],
  entities: [WalletEntity, WalletTransactionEntity, FinanceKeyEntity],
  providers: [
    FinancePartitions,
    FinanceSignals,
    { provide: WALLETS, useClass: WalletRepository },
    { provide: LEDGER, useClass: LedgerRepository },
    { provide: FINANCE_KEYS, useClass: FinanceKeyRepository },
  ],
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
export class FinancePlugin {}

import type { Provider } from '@nestjs/common';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { FinanceEventSignals } from '../finance-event.signals';
import { StoresAdapter } from '../stores.adapter';
import { StockPurchaseConsumer } from './stock-purchase.consumer';

export const STOCK_PURCHASE_PROVIDERS: Provider[] = [
  FinanceEventSignals,
  StockPurchaseConsumer,
  StoresAdapter,
  {
    provide: PostStockPurchaseService,
    useFactory: (stores: StoresAdapter, wallets: Wallets, ledger: Ledger, keys: FinanceKeys) =>
      new PostStockPurchaseService({ stores, wallets, ledger, keys }),
    inject: [StoresAdapter, WALLETS, LEDGER, FINANCE_KEYS],
  },
];

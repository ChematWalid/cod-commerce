import type { Provider } from '@nestjs/common';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { FinanceEventSignals } from '../finance-event.signals';
import { StockItemsAdapter } from '../stock-items.adapter';
import { StoresAdapter } from '../stores.adapter';
import { StockPurchaseConsumer } from './stock-purchase.consumer';

type Ports = [StoresAdapter, StockItemsAdapter, Wallets, Ledger, FinanceKeys];

export const STOCK_PURCHASE_PROVIDERS: Provider[] = [
  FinanceEventSignals,
  StockPurchaseConsumer,
  StoresAdapter,
  StockItemsAdapter,
  {
    provide: PostStockPurchaseService,
    useFactory: (...[stores, stockItems, wallets, ledger, keys]: Ports) =>
      new PostStockPurchaseService({ stores, stockItems, wallets, ledger, keys }),
    inject: [StoresAdapter, StockItemsAdapter, WALLETS, LEDGER, FINANCE_KEYS],
  },
];

import type { Provider } from '@nestjs/common';
import { CorrectStockPurchaseService } from '../../application/wallets/correct-stock-purchase.service';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { FinanceEventSignals } from '../finance-event.signals';
import { StockItemsAdapter } from '../stock-items.adapter';
import { StoresAdapter } from '../stores.adapter';
import { StockCorrectionConsumer } from './stock-correction.consumer';
import { StockPurchaseConsumer } from './stock-purchase.consumer';

type Ports = [StoresAdapter, StockItemsAdapter, Wallets, Ledger, FinanceKeys];

export const STOCK_PURCHASE_PROVIDERS: Provider[] = [
  FinanceEventSignals,
  StockPurchaseConsumer,
  StockCorrectionConsumer,
  StoresAdapter,
  StockItemsAdapter,
  {
    provide: PostStockPurchaseService,
    useFactory: (...[stores, stockItems, wallets, ledger, keys]: Ports) =>
      new PostStockPurchaseService({ stores, stockItems, wallets, ledger, keys }),
    inject: [StoresAdapter, StockItemsAdapter, WALLETS, LEDGER, FINANCE_KEYS],
  },
  {
    provide: CorrectStockPurchaseService,
    useFactory: (ledger: Ledger, keys: FinanceKeys) => new CorrectStockPurchaseService({ ledger, keys }),
    inject: [LEDGER, FINANCE_KEYS],
  },
];

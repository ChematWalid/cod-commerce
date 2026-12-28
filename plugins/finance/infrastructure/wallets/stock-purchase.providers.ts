import type { Provider } from '@nestjs/common';
import { PostStockPurchaseService } from '../../application/wallets/post-stock-purchase.service';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { FinanceEventSignals } from '../finance-event.signals';
import { StockPurchaseConsumer } from './stock-purchase.consumer';

export const STOCK_PURCHASE_PROVIDERS: Provider[] = [
  FinanceEventSignals,
  StockPurchaseConsumer,
  {
    provide: PostStockPurchaseService,
    useFactory: (wallets: Wallets, ledger: Ledger, keys: FinanceKeys) =>
      new PostStockPurchaseService({ wallets, ledger, keys }),
    inject: [WALLETS, LEDGER, FINANCE_KEYS],
  },
];

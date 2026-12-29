import type { Provider } from '@nestjs/common';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { MoneyMapService } from '../../application/outlook/money-map.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { HeldCashAdapter } from '../collections/held-cash.adapter';
import { StockValueAdapter } from './stock-value.adapter';

export const OUTLOOK_PROVIDERS: Provider[] = [
  StockValueAdapter,
  {
    provide: MoneyMapService,
    useFactory: (carriers: HeldCashService, cash: HeldCashAdapter, stock: StockValueAdapter, wallets: WalletViews) =>
      new MoneyMapService({ carriers, cash, stock, wallets }),
    inject: [HeldCashService, HeldCashAdapter, StockValueAdapter, WalletViews],
  },
];

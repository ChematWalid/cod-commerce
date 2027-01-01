import type { Provider } from '@nestjs/common';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { MoneyMapService } from '../../application/outlook/money-map.service';
import { OutlookService } from '../../application/outlook/outlook.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { DUE_EXPENSES, type DueExpenses } from '../../domain/ports/due-expenses.port';
import { HeldCashAdapter } from '../collections/held-cash.adapter';
import { StockValueAdapter } from './stock-value.adapter';

const nothingDue: DueExpenses = { between: () => Promise.resolve([]) };

export const OUTLOOK_PROVIDERS: Provider[] = [
  StockValueAdapter,
  { provide: DUE_EXPENSES, useValue: nothingDue },
  {
    provide: OutlookService,
    useFactory: (expenses: DueExpenses, wallets: WalletViews) => new OutlookService({ expenses, wallets }),
    inject: [DUE_EXPENSES, WalletViews],
  },
  {
    provide: MoneyMapService,
    useFactory: (carriers: HeldCashService, cash: HeldCashAdapter, stock: StockValueAdapter, wallets: WalletViews) =>
      new MoneyMapService({ carriers, cash, stock, wallets }),
    inject: [HeldCashService, HeldCashAdapter, StockValueAdapter, WalletViews],
  },
];

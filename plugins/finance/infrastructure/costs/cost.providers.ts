import type { Provider } from '@nestjs/common';
import { AddExpenseService } from '../../application/costs/add-expense.service';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { ChangeExpenseService } from '../../application/costs/change-expense.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import type { CostPorts } from '../../application/costs/cost-ports';
import {
  AD_SPEND_CORRECTIONS,
  CorrectBookedAmountService,
  EXPENSE_CORRECTIONS,
} from '../../application/costs/correct-booked-amount.service';
import { RecordAdSpendService } from '../../application/costs/record-ad-spend.service';
import { SetExchangeRateService } from '../../application/costs/set-exchange-rate.service';
import type { BookedAmounts } from '../../domain/ports/booked-amounts.port';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { WALLET_USES } from '../../domain/ports/wallet-uses.port';
import { WALLETS } from '../../domain/ports/wallets.port';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { FinanceSettingsRepository } from '../finance-settings.repository';
import { StoresAdapter } from '../stores.adapter';
import { AdSpendRepository } from './ad-spend.repository';
import { ExchangeRateRepository } from './exchange-rate.repository';
import { ExpenseEntryRepository } from './expense-entry.repository';
import { ExpenseRepository } from './expense.repository';
import { ProductAdsAdapter } from './product-ads.adapter';
import { StoreProductsAdapter } from './store-products.adapter';

const COST_PORTS = Symbol('CostPorts');

const SERVICES = [
  BookDueExpenses,
  ChangeExpenseService,
  RecordAdSpendService,
  SetExchangeRateService,
  CostListsService,
] as const;

type Ports = [
  CostPorts['expenses'],
  CostPorts['entries'],
  CostPorts['adSpends'],
  CostPorts['rates'],
  CostPorts['stores'],
  CostPorts['products'],
  CostPorts['ads'],
  CostPorts['wallets'],
  CostPorts['ledger'],
  CostPorts['keys'],
  CostPorts['settings'],
  CostPorts['activity'],
];

const correctionsOf = (token: symbol, Booked: new (...args: never[]) => BookedAmounts): Provider => ({
  provide: token,
  useFactory: (ports: CostPorts, booked: BookedAmounts) => new CorrectBookedAmountService(ports, booked),
  inject: [COST_PORTS, Booked],
});

export const COST_PROVIDERS: Provider[] = [
  ExpenseRepository,
  ExpenseEntryRepository,
  AdSpendRepository,
  ExchangeRateRepository,
  StoreProductsAdapter,
  ProductAdsAdapter,
  { provide: WALLET_USES, useExisting: ExpenseRepository },
  {
    provide: COST_PORTS,
    useFactory: (
      ...[expenses, entries, adSpends, rates, stores, products, ads, wallets, ledger, keys, settings, activity]: Ports
    ): CostPorts => ({
      ...{ expenses, entries, adSpends, rates, stores, products, ads },
      ...{ wallets, ledger, keys, settings, activity },
    }),
    inject: [
      ExpenseRepository,
      ExpenseEntryRepository,
      AdSpendRepository,
      ExchangeRateRepository,
      StoresAdapter,
      StoreProductsAdapter,
      ProductAdsAdapter,
      WALLETS,
      LEDGER,
      FINANCE_KEYS,
      FinanceSettingsRepository,
      FinanceActivityAdapter,
    ],
  },
  {
    provide: AddExpenseService,
    useFactory: (ports: CostPorts, due: BookDueExpenses) => new AddExpenseService(ports, due),
    inject: [COST_PORTS, BookDueExpenses],
  },
  correctionsOf(EXPENSE_CORRECTIONS, ExpenseEntryRepository),
  correctionsOf(AD_SPEND_CORRECTIONS, AdSpendRepository),
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: CostPorts) => new Service(ports),
    inject: [COST_PORTS],
  })),
];

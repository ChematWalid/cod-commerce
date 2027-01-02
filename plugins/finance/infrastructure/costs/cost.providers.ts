import { ProductNamesReader, StoreProductsReader } from '@cod/plugin-catalog';
import { BaseSalariesReader, MemberNamesReader } from '@cod/plugin-team';
import { asOperationContext, BusinessStoreDirectory, BusinessTransactions } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { AddExpenseService } from '../../application/costs/add-expense.service';
import { BookDueExpenses } from '../../application/costs/book-due-expenses.service';
import { BookSalaryService } from '../../application/costs/book-salary.service';
import { ChangeExpenseService } from '../../application/costs/change-expense.service';
import { ComingExpensesService } from '../../application/costs/coming-expenses.service';
import { CostListsService } from '../../application/costs/cost-lists.service';
import type { CostPorts } from '../../application/costs/cost-ports';
import { CostProductsService } from '../../application/costs/cost-products.service';
import {
  AD_SPEND_CORRECTIONS,
  CorrectBookedAmountService,
  EXPENSE_CORRECTIONS,
  SALARY_CORRECTIONS,
} from '../../application/costs/correct-booked-amount.service';
import { FixedCostsService } from '../../application/costs/fixed-costs.service';
import { ProcessDueExpensesService } from '../../application/costs/process-due-expenses.service';
import { RecordAdSpendService } from '../../application/costs/record-ad-spend.service';
import { SetExchangeRateService } from '../../application/costs/set-exchange-rate.service';
import type { BookedAmounts } from '../../domain/ports/booked-amounts.port';
import { DUE_EXPENSES } from '../../domain/ports/due-expenses.port';
import { ExpenseNames } from '../../domain/ports/expense-names.port';
import { FixedCosts } from '../../domain/ports/fixed-costs.port';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { WALLET_USES } from '../../domain/ports/wallet-uses.port';
import { WALLETS } from '../../domain/ports/wallets.port';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { FinanceSettingsRepository } from '../finance-settings.repository';
import { contextOf } from '../scope-context';
import { StoresAdapter } from '../stores.adapter';
import { AdSpendRepository } from './ad-spend.repository';
import { OtelCorrectionSignals } from './correction.signals';
import { DueExpenseScan } from './due-expense.scan';
import { ExchangeRateRepository } from './exchange-rate.repository';
import { ExpenseEntryRepository } from './expense-entry.repository';
import { ExpenseRepository } from './expense.repository';
import { OtelExpenseSignals } from './expense.signals';
import { FixedCostsReader } from './fixed-costs.reader';
import { ProductAdsAdapter } from './product-ads.adapter';
import { SalaryEntryRepository } from './salary-entry.repository';
import { SalaryPaidConsumer } from './salary-paid.consumer';
import { StoreProductsAdapter } from './store-products.adapter';

const COST_PORTS = Symbol('CostPorts');

const SERVICES = [
  BookDueExpenses,
  BookSalaryService,
  ChangeExpenseService,
  RecordAdSpendService,
  SetExchangeRateService,
  CostListsService,
  CostProductsService,
  FixedCostsService,
] as const;

type Ports = [
  CostPorts['expenses'],
  CostPorts['entries'],
  CostPorts['salaries'],
  CostPorts['memberNames'],
  CostPorts['adSpends'],
  CostPorts['rates'],
  CostPorts['stores'],
  CostPorts['products'],
  CostPorts['ads'],
  CostPorts['productSearch'],
  CostPorts['productNames'],
  CostPorts['wallets'],
  CostPorts['ledger'],
  CostPorts['keys'],
  CostPorts['settings'],
  CostPorts['activity'],
  CostPorts['signals'],
  CostPorts['corrections'],
];

const correctionsOf = (token: symbol, Booked: new (...args: never[]) => BookedAmounts): Provider => ({
  provide: token,
  useFactory: (ports: CostPorts, booked: BookedAmounts) => new CorrectBookedAmountService(ports, booked),
  inject: [COST_PORTS, Booked],
});

export const COST_PROVIDERS: Provider[] = [
  ExpenseRepository,
  ExpenseEntryRepository,
  SalaryEntryRepository,
  SalaryPaidConsumer,
  AdSpendRepository,
  ExchangeRateRepository,
  StoreProductsAdapter,
  ProductAdsAdapter,
  OtelExpenseSignals,
  OtelCorrectionSignals,
  DueExpenseScan,
  { provide: ExpenseNames, useExisting: ExpenseRepository },
  { provide: FixedCosts, useClass: FixedCostsReader },
  { provide: WALLET_USES, useExisting: ExpenseRepository },
  {
    provide: COST_PORTS,
    useFactory: (
      ...[
        expenses,
        entries,
        salaries,
        memberNames,
        adSpends,
        rates,
        stores,
        products,
        ads,
        productSearch,
        productNames,
        wallets,
        ledger,
        keys,
        settings,
        activity,
        signals,
        corrections,
      ]: Ports
    ): CostPorts => ({
      ...{ expenses, entries, salaries, memberNames, adSpends, rates },
      ...{ stores, products, ads, productSearch, productNames },
      ...{ wallets, ledger, keys, settings, activity, signals, corrections },
    }),
    inject: [
      ExpenseRepository,
      ExpenseEntryRepository,
      SalaryEntryRepository,
      MemberNamesReader,
      AdSpendRepository,
      ExchangeRateRepository,
      StoresAdapter,
      StoreProductsAdapter,
      ProductAdsAdapter,
      StoreProductsReader,
      ProductNamesReader,
      WALLETS,
      LEDGER,
      FINANCE_KEYS,
      FinanceSettingsRepository,
      FinanceActivityAdapter,
      OtelExpenseSignals,
      OtelCorrectionSignals,
    ],
  },
  {
    provide: AddExpenseService,
    useFactory: (ports: CostPorts, due: BookDueExpenses) => new AddExpenseService(ports, due),
    inject: [COST_PORTS, BookDueExpenses],
  },
  {
    provide: ProcessDueExpensesService,
    // eslint-disable-next-line max-params -- wiring: one argument per port
    useFactory: (
      pages: DueExpenseScan,
      transactions: BusinessTransactions,
      due: BookDueExpenses,
      signals: OtelExpenseSignals,
      directory: BusinessStoreDirectory,
    ) =>
      new ProcessDueExpensesService({
        ...{ pages, transactions, due, signals },
        businesses: {
          isActive: (tx) => directory.isActiveBusiness(asOperationContext(contextOf(tx)), tx.businessId),
        },
      }),
    inject: [DueExpenseScan, BusinessTransactions, BookDueExpenses, OtelExpenseSignals, BusinessStoreDirectory],
  },
  {
    provide: DUE_EXPENSES,
    useFactory: (expenses: ExpenseRepository, entries: ExpenseEntryRepository, salaries: BaseSalariesReader) =>
      new ComingExpensesService({ expenses, entries, salaries }),
    inject: [ExpenseRepository, ExpenseEntryRepository, BaseSalariesReader],
  },
  correctionsOf(EXPENSE_CORRECTIONS, ExpenseEntryRepository),
  correctionsOf(SALARY_CORRECTIONS, SalaryEntryRepository),
  correctionsOf(AD_SPEND_CORRECTIONS, AdSpendRepository),
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: CostPorts) => new Service(ports),
    inject: [COST_PORTS],
  })),
];

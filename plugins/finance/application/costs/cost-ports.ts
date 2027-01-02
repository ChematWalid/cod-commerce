import {
  PLATFORM_CURRENCY_CODE,
  ProductNotFoundError,
  StoreNotFoundError,
  type TenantScope,
  type WalletCurrency,
} from '@cod/shared';
import { ProductOfAnotherStoreError } from '../../domain/costs/cost-errors';
import type { CostScope } from '../../domain/costs/expense';
import type { AdSpends, ProductAds } from '../../domain/ports/ad-spends.port';
import type { CorrectionSignals } from '../../domain/ports/correction-signals.port';
import type { ExpenseSignals } from '../../domain/ports/due-expense-run.port';
import type { ExchangeRates } from '../../domain/ports/exchange-rates.port';
import type { ExpenseEntries, Expenses } from '../../domain/ports/expenses.port';
import type { FinanceActivityLog } from '../../domain/ports/finance-activity.port';
import type { FinanceSettings } from '../../domain/ports/finance-settings.port';
import type { FinanceKeys } from '../../domain/ports/keys.port';
import type { Ledger } from '../../domain/ports/ledger.port';
import type { MemberNames, Salaries } from '../../domain/ports/salaries.port';
import type { ProductNames } from '../../domain/ports/product-names.port';
import type { ProductSearch } from '../../domain/ports/product-search.port';
import type { StoreProducts } from '../../domain/ports/store-products.port';
import type { Stores } from '../../domain/ports/stores.port';
import type { Wallets } from '../../domain/ports/wallets.port';
import { requireOpen } from '../../domain/wallets/wallet';
import { lockWallet } from '../wallets/wallet-desk-ports';

export interface CostPorts {
  readonly expenses: Expenses;
  readonly entries: ExpenseEntries;
  readonly salaries: Salaries;
  readonly memberNames: MemberNames;
  readonly adSpends: AdSpends;
  readonly rates: ExchangeRates;
  readonly stores: Stores;
  readonly products: StoreProducts;
  readonly ads: ProductAds;
  readonly productSearch: ProductSearch;
  readonly productNames: ProductNames;
  readonly wallets: Wallets;
  readonly ledger: Ledger;
  readonly keys: FinanceKeys;
  readonly settings: FinanceSettings;
  readonly activity: FinanceActivityLog;
  readonly signals: Pick<ExpenseSignals, 'booked'>;
  readonly corrections: CorrectionSignals;
}

export async function requireCostScope(
  { stores, products }: Pick<CostPorts, 'stores' | 'products'>,
  scope: TenantScope,
  { storeId, productId }: CostScope,
): Promise<void> {
  if (storeId === null) return;
  if (!(await stores.has(scope, storeId))) throw new StoreNotFoundError();
  if (productId === null || (await products.isInStore(scope, storeId, productId))) return;
  throw (await products.isInBusiness(scope, productId)) ? new ProductOfAnotherStoreError() : new ProductNotFoundError();
}

export async function requirePayingWallet(
  { wallets }: Pick<CostPorts, 'wallets'>,
  tx: TenantScope,
  walletId: string | null,
  currency: WalletCurrency = PLATFORM_CURRENCY_CODE,
): Promise<void> {
  if (walletId !== null) requireOpen(await lockWallet(wallets, tx, walletId, 'share'), currency);
}

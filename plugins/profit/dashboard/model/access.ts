import { FINANCE_KEYS_OF as K, jobsHeld, type PermissionKey } from '@cod/shared';

const KEYS_OF = {
  addsCosts: [K.addExpenses],
  opensCosts: [K.viewExpenses],
  opensAdSpend: [K.viewAdSpend],
  opensRefunds: [K.viewRefunds],
  opensOrders: ['orders.view'],
  seesBuyPrices: [K.viewBuyPrices],
  addsBuyPrices: ['inventory.stock.view', 'inventory.buy-prices', 'inventory.buy-prices.edit'],
  opensMissingUnits: ['inventory.missing.view'],
} as const satisfies Record<string, readonly PermissionKey[]>;

export type ReportAccess = Readonly<Record<keyof typeof KEYS_OF, boolean>>;

export const reportAccessOf = (held: ReadonlySet<string>): ReportAccess => jobsHeld(KEYS_OF, held);

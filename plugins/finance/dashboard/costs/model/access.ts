import { FINANCE_KEYS_OF as K, jobsHeld, NAMES_A_WALLET, type PermissionKey } from '@cod/shared';

const KEYS_OF = {
  seesCosts: [K.viewExpenses],
  addsCosts: [K.addExpenses],
  editsCosts: [K.editExpenses, K.viewExpenses],
  correctsCosts: [K.correctExpenses, K.viewExpenses],
  seesSalaries: [K.viewSalaries, K.viewExpenses],
  correctsSalaries: [K.correctExpenses, K.viewSalaries, K.viewExpenses],
  usesWallets: [K.recordEntries],
  seesAdSpend: [K.viewAdSpend],
  recordsAdSpend: [K.recordAdSpend],
  correctsAdSpend: [K.correctAdSpend, K.viewAdSpend],
  setsRates: [K.editRates, K.viewAdSpend],
  correctsRates: [K.correctRates, K.viewAdSpend],
  picksProducts: ['catalog.products.view'],
} as const satisfies Record<string, readonly PermissionKey[]>;

export type CostAccess = Readonly<Record<keyof typeof KEYS_OF | 'namesWallets', boolean>>;

export const costAccessOf = (held: ReadonlySet<string>): CostAccess => ({
  ...jobsHeld(KEYS_OF, held),
  namesWallets: NAMES_A_WALLET.some((key) => held.has(key)),
});

export const COSTS_TABS = ['costs', 'ad-spend', 'rates'] as const;
export type CostsTab = (typeof COSTS_TABS)[number];

const IS_OPEN: Readonly<Record<CostsTab, (access: CostAccess) => boolean>> = {
  costs: ({ seesCosts, addsCosts }) => seesCosts || addsCosts,
  'ad-spend': ({ seesAdSpend, recordsAdSpend }) => seesAdSpend || recordsAdSpend,
  rates: ({ seesAdSpend }) => seesAdSpend,
};

export const costsTabsFor = (access: CostAccess): readonly CostsTab[] =>
  COSTS_TABS.filter((tab) => IS_OPEN[tab](access));

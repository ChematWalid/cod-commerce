import { FINANCE_KEYS_OF as K, jobsHeld, type PermissionKey } from '@cod/shared';

const SEES_BALANCES = [K.viewWallets, K.viewBuyPrices] as const;

const KEYS_OF = {
  seesCash: [K.viewCarrierCash],
  seesBalances: SEES_BALANCES,
  seesRefunds: [K.viewRefunds],
  seesOutlook: [...SEES_BALANCES, K.viewExpenses],
  managesWallets: [K.manageWallets],
  archivesWallets: [K.manageWallets, ...SEES_BALANCES],
  setsBalances: [K.correctWallets, ...SEES_BALANCES],
  recordsCapital: [K.correctWallets],
  recordsEntries: [K.recordEntries],
  movesMoney: [K.recordTransfers],
  recordsCollections: [K.recordCollections, K.viewCarrierCash],
  paysCharges: [K.payCharges, K.viewCarrierCash],
  undoesCollections: [K.undoCollections, K.viewCarrierCash],
  correctsCarriers: [K.correctCarrierBalance, K.viewCarrierCash],
  editsSettings: [K.editSettings, K.viewCarrierCash],
  paysRefunds: [K.recordRefunds, K.viewRefunds],
  correctsRefunds: [K.correctRefunds, K.viewRefunds],
  recordsCompensations: [K.recordCompensations, K.viewCarrierCash],
  correctsCompensations: [K.correctCompensations, K.viewCarrierCash],
} as const satisfies Record<string, readonly PermissionKey[]>;

export type Access = Readonly<Record<keyof typeof KEYS_OF | 'seesMoneyMap', boolean>>;

export const accessOf = (held: ReadonlySet<string>): Access => ({
  ...jobsHeld(KEYS_OF, held),
  seesMoneyMap: held.has(K.viewCarrierCash) || held.has(K.viewBuyPrices),
});

export const FINANCE_TABS = ['wallets', 'carrier-cash', 'to-give-back', 'lost-parcels'] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number];

const IS_OPEN: Readonly<Record<FinanceTab, (access: Access) => boolean>> = {
  wallets: (access) =>
    access.seesBalances || access.managesWallets || access.recordsCapital || access.recordsEntries || access.movesMoney,
  'carrier-cash': ({ seesCash }) => seesCash,
  'to-give-back': ({ seesRefunds }) => seesRefunds,
  'lost-parcels': ({ seesCash }) => seesCash,
};

export const tabsFor = (access: Access): readonly FinanceTab[] => FINANCE_TABS.filter((tab) => IS_OPEN[tab](access));

export const tabShown = <Tab extends string>(tabs: readonly Tab[], asked: Tab | undefined): Tab | undefined =>
  tabs.find((tab) => tab === asked) ?? tabs[0];

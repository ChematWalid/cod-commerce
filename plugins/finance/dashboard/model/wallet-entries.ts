import { FINANCE_ROUTES as R, isolateName, type MovementKind, type WalletView } from '@cod/shared';
import type { EntrySpec } from './entry';

const ofWallet = (route: string, { id }: Pick<WalletView, 'id'>): string => route.replace(':id', id);

const NAME = 'finance.wallet-name';

const movement =
  (kind: MovementKind): EntrySpec['write'] =>
  ({ walletId, amount, note }) => ({ path: R.movements, body: { kind, walletId, amount, note } });

const MOVED = { amount: { labelId: 'finance.amount' }, note: 'free' } as const;
const INTO = { ...MOVED, wallet: { labelId: 'finance.into-wallet' } } as const;
const OUT_OF = { ...MOVED, wallet: { labelId: 'finance.out-of-wallet' } } as const;

export const ADD_CASH: EntrySpec = {
  ...{ title: { id: 'finance.add-cash' }, body: { id: 'finance.add-cash-body' } },
  ...{ saveId: 'finance.add-cash', savedId: 'finance.cash-added', fields: INTO, write: movement('add-cash') },
};

export const SPEND: EntrySpec = {
  ...{ title: { id: 'finance.spend' }, body: { id: 'finance.spend-body' } },
  ...{ saveId: 'finance.spend', savedId: 'finance.spent', fields: OUT_OF, write: movement('spend') },
};

export const CAPITAL_IN: EntrySpec = {
  ...{ title: { id: 'finance.capital-in' }, body: { id: 'finance.capital-in-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.capital-saved', fields: INTO, write: movement('capital-add') },
};

export const CAPITAL_OUT: EntrySpec = {
  ...{ title: { id: 'finance.capital-out' }, body: { id: 'finance.capital-out-body' } },
  ...{ saveId: 'finance.save', savedId: 'finance.capital-saved', fields: OUT_OF, write: movement('capital-reduce') },
};

export const MOVE_MONEY: EntrySpec = {
  ...{ title: { id: 'finance.move-money' }, body: { id: 'finance.move-money-body' } },
  ...{ saveId: 'finance.move-money', savedId: 'finance.money-moved', fields: { ...OUT_OF, target: true } },
  write: ({ walletId: fromWalletId, toWalletId, amount, note }) => ({
    path: R.transfers,
    body: { fromWalletId, toWalletId, amount, note },
  }),
};

export const NEW_WALLET: EntrySpec = {
  ...{ title: { id: 'finance.new-wallet' }, body: { id: 'finance.new-wallet-body' } },
  ...{
    saveId: 'finance.new-wallet-save',
    savedId: 'finance.wallet-made',
    fields: { name: { labelId: NAME, initial: '' }, currency: true },
  },
  write: ({ name, currency }) => ({ path: R.wallets, body: { name, currency } }),
};

export const setBalanceOf = (wallet: WalletView, name: string): EntrySpec => ({
  title: { id: 'finance.set-balance-of', values: { name: isolateName(name) } },
  ...{ body: { id: 'finance.set-balance-body' }, saveId: 'finance.save', savedId: 'finance.balance-saved' },
  fields: {
    ...{ amount: { labelId: 'finance.actual', mayBeZero: true }, note: 'needed' },
    fixedCurrency: wallet.currency,
  },
  write: ({ amount: actual, note }) => ({
    path: ofWallet(R.balance, wallet),
    body: { actual, seen: wallet.balance, note },
  }),
});

export const renameOf = (wallet: WalletView, name: string): EntrySpec => ({
  title: { id: 'finance.rename-of', values: { name: isolateName(name) } },
  ...{ body: { id: 'finance.rename-body' }, saveId: 'finance.save', savedId: 'finance.renamed' },
  fields: { name: { labelId: NAME, initial: name } },
  write: ({ name: next }) => ({ path: ofWallet(R.wallet, wallet), method: 'PATCH', body: { name: next } }),
});

export const archiveOf = (wallet: WalletView, name: string): EntrySpec => ({
  title: { id: 'finance.archive-of', values: { name: isolateName(name) } },
  ...{ body: { id: 'finance.archive-body' }, saveId: 'finance.archive', savedId: 'finance.archived', fields: {} },
  write: () => ({ path: ofWallet(R.wallet, wallet), method: 'PATCH', body: { archived: true } }),
});

export const bringBackOf = (wallet: WalletView, name: string): EntrySpec => ({
  title: { id: 'finance.bring-back-of', values: { name: isolateName(name) } },
  body: { id: 'finance.bring-back-body' },
  ...{ saveId: 'finance.bring-back', savedId: 'finance.brought-back', fields: {} },
  write: () => ({ path: ofWallet(R.wallet, wallet), method: 'PATCH', body: { archived: false } }),
});

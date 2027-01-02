import {
  type DueMethod,
  localMinuteOf,
  type WalletCurrency,
  type WalletView,
  type Words,
  HOME_CURRENCY,
} from '@cod/shared';
import { typedAmountOf } from './amount';
import type { Write } from './write';

export interface EntryForm {
  readonly amount: string;
  readonly walletId: string;
  readonly toWalletId: string;
  readonly method: DueMethod;
  readonly occurredAt: string;
  readonly note: string;
  readonly name: string;
  readonly currency: WalletCurrency;
  readonly day: string;
  readonly category: string;
}

export interface Entry extends Pick<EntryForm, 'method' | 'name' | 'currency' | 'occurredAt' | 'day' | 'category'> {
  readonly amount: number;
  readonly walletId: string | null;
  readonly toWalletId: string;
  readonly note: string | undefined;
}

export interface EntryFields {
  readonly name?: { readonly labelId: string; readonly initial: string };
  readonly category?: { readonly initial: string };
  readonly currency?: true;
  readonly wallet?: {
    readonly labelId: string;
    readonly isHomeOnly?: true;
    readonly noneId?: string;
    readonly initial?: string;
  };
  readonly target?: true;
  readonly amount?: { readonly labelId: string; readonly initial?: string; readonly mayBeZero?: true };
  readonly fixedCurrency?: WalletCurrency;
  readonly method?: true;
  readonly when?: true;
  readonly day?: { readonly labelId: string; readonly initial: string; readonly min?: string; readonly max?: string };
  readonly note?: 'needed' | 'free';
}

export interface EntrySpec {
  readonly title: Words;
  readonly body: Words;
  readonly saveId: string;
  readonly savedId: string;
  readonly fields: EntryFields;
  readonly write: (entry: Entry) => Write;
}

export const NO_WALLET = 'none';

const NOTHING_YET = { initial: '' } as const;
const EVERY_START = {
  name: NOTHING_YET,
  amount: NOTHING_YET,
  wallet: NOTHING_YET,
  day: NOTHING_YET,
  category: NOTHING_YET,
} as const;

export const firstForm = (fields: EntryFields, now: Date): EntryForm => {
  const { name, amount, wallet, day, category } = { ...EVERY_START, ...fields };
  return {
    ...{ name: name.initial, amount: amount.initial ?? '', walletId: wallet.initial ?? '', toWalletId: '' },
    ...{ day: day.initial, category: category.initial, occurredAt: localMinuteOf(now) },
    ...{ method: 'cash', currency: HOME_CURRENCY, note: '' },
  };
};

export const openOnes = (wallets: readonly WalletView[]): readonly WalletView[] =>
  wallets.filter(({ isArchived }) => isArchived !== true);

export const chosenOf = (wallets: readonly WalletView[], id: string): WalletView | undefined =>
  wallets.find((wallet) => wallet.id === id) ?? wallets.find(({ isDefault }) => isDefault) ?? wallets[0];

export interface WalletChoices {
  readonly from: readonly WalletView[];
  readonly to: readonly WalletView[];
  readonly wallet: WalletView | undefined;
  readonly target: WalletView | undefined;
  readonly currency: WalletCurrency;
}

export function walletChoicesOf(
  { wallet: asked, fixedCurrency }: EntryFields,
  { walletId, toWalletId }: Pick<EntryForm, 'walletId' | 'toWalletId'>,
  wallets: readonly WalletView[],
): WalletChoices {
  const from = openOnes(wallets).filter(({ currency }) => asked?.isHomeOnly !== true || currency === HOME_CURRENCY);
  const wallet = walletId === NO_WALLET ? undefined : chosenOf(from, walletId);
  const to = openOnes(wallets).filter(({ id, currency }) => id !== wallet?.id && currency === wallet?.currency);
  const currency = fixedCurrency ?? wallet?.currency ?? HOME_CURRENCY;
  return { from, to, wallet, target: chosenOf(to, toWalletId), currency };
}

export type EntryProblems = Partial<Record<'name' | 'amount' | 'wallet' | 'target' | 'when' | 'day' | 'note', string>>;

export interface ReadEntry {
  readonly entry: Entry;
  readonly problems: EntryProblems;
}

type Check = (fields: EntryFields, entry: Entry, form: EntryForm, choices: WalletChoices) => string | undefined;

function amountProblemOf({ amount: asked }: EntryFields, form: EntryForm, { currency }: WalletChoices) {
  if (asked === undefined) return undefined;
  const amount = typedAmountOf(form.amount, currency);
  if (amount === undefined) return 'finance.amount-invalid';
  return amount === null || (amount === 0 && asked.mayBeZero !== true) ? 'finance.amount-needed' : undefined;
}

const when = (isWrong: boolean, id: string): string | undefined => (isWrong ? id : undefined);

const CHECKS: Readonly<Record<keyof EntryProblems, Check>> = {
  name: (fields, { name }) => when(fields.name !== undefined && name === '', 'finance.name-needed'),
  amount: (fields, _entry, form, choices) => amountProblemOf(fields, form, choices),
  wallet: (fields, { walletId }, form) =>
    when(fields.wallet !== undefined && walletId === null && form.walletId !== NO_WALLET, 'finance.wallet-needed'),
  target: (fields, { toWalletId }) => when(fields.target === true && toWalletId === '', 'finance.target-needed'),
  when: (fields, { occurredAt }) => when(fields.when === true && occurredAt === '', 'finance.when-needed'),
  day: (fields, { day }) => when(fields.day !== undefined && day === '', 'finance.day-needed'),
  note: (fields, { note }) => when(fields.note === 'needed' && note === undefined, 'finance.note-needed'),
};

function instantOf(local: string): string {
  const at = new Date(local);
  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
}

export function readEntry(fields: EntryFields, form: EntryForm, choices: WalletChoices): ReadEntry {
  const { method, currency, walletId, day, category } = form;
  const note = form.note.trim();
  const entry: Entry = {
    ...{ method, currency, day, category, name: form.name.trim(), note: note === '' ? undefined : note },
    amount: typedAmountOf(form.amount, choices.currency) ?? 0,
    walletId: walletId === NO_WALLET ? null : (choices.wallet?.id ?? null),
    toWalletId: choices.target?.id ?? '',
    occurredAt: instantOf(form.occurredAt),
  };
  const problems = Object.entries(CHECKS).flatMap(([field, check]) => {
    const id = check(fields, entry, form, choices);
    return id === undefined ? [] : [[field, id] as const];
  });
  return { entry, problems: Object.fromEntries(problems) };
}

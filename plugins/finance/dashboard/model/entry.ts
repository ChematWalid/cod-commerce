import type { DueMethod, WalletCurrency, WalletView } from '@cod/shared';
import { HOME_CURRENCY, typedAmountOf } from './amount';
import type { Words } from './words';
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
}

export interface Entry extends Pick<EntryForm, 'method' | 'name' | 'currency' | 'occurredAt'> {
  readonly amount: number;
  readonly walletId: string | null;
  readonly toWalletId: string;
  readonly note: string | undefined;
}

export interface EntryFields {
  readonly name?: string;
  readonly currency?: true;
  readonly wallet?: { readonly labelId: string; readonly isHomeOnly?: true; readonly noneId?: string };
  readonly target?: true;
  readonly amount?: { readonly labelId: string; readonly initial?: string; readonly mayBeZero?: true };
  readonly fixedCurrency?: WalletCurrency;
  readonly method?: true;
  readonly when?: true;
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

const two = (value: number): string => String(value).padStart(2, '0');

export const localMinuteOf = (at: Date): string =>
  `${String(at.getFullYear())}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;

export const firstForm = ({ name = '', amount }: EntryFields, now: Date): EntryForm => ({
  ...{ amount: amount?.initial ?? '', walletId: '', toWalletId: '', method: 'cash' },
  ...{ occurredAt: localMinuteOf(now), note: '', name, currency: HOME_CURRENCY },
});

const openOnes = (wallets: readonly WalletView[]): readonly WalletView[] =>
  wallets.filter(({ isArchived }) => isArchived !== true);

const chosenOf = (wallets: readonly WalletView[], id: string): WalletView | undefined =>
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

export type EntryProblems = Partial<Record<'name' | 'amount' | 'wallet' | 'target' | 'when' | 'note', string>>;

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
  note: (fields, { note }) => when(fields.note === 'needed' && note === undefined, 'finance.note-needed'),
};

function instantOf(local: string): string {
  const at = new Date(local);
  return Number.isNaN(at.getTime()) ? '' : at.toISOString();
}

export function readEntry(fields: EntryFields, form: EntryForm, choices: WalletChoices): ReadEntry {
  const { method, currency, walletId } = form;
  const note = form.note.trim();
  const entry: Entry = {
    ...{ method, currency, name: form.name.trim(), note: note === '' ? undefined : note },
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

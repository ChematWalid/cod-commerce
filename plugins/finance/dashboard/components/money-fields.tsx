import { DateField, ErrorText, SelectField, TextAreaField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import {
  EXPENSE_CATEGORIES,
  FINANCE_NOTE_MAX,
  WALLET_CURRENCY_DECIMALS,
  type WalletCurrency,
  type WalletView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { NO_WALLET } from '../model/entry';
import { categoryLabelOf } from '../model/expense-category';

export const CURRENCY_IDS: Readonly<Record<WalletCurrency, string>> = {
  DZD: 'finance.currency-dzd',
  USD: 'finance.currency-usd',
  EUR: 'finance.currency-eur',
};

export function FieldProblem({ id }: { readonly id: string | undefined }): ReactNode {
  const { i18n } = useLingui();
  return id === undefined ? null : <ErrorText>{i18n._(id)}</ErrorText>;
}

interface NoteProps {
  readonly note: string;
  readonly isNeeded: boolean;
  readonly problemId?: string | undefined;
  readonly onChange: (note: string) => void;
}

export function NoteField({ note, isNeeded, problemId, onChange }: NoteProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextAreaField
      label={i18n._(isNeeded ? 'finance.note' : 'finance.note-optional')}
      maxLength={FINANCE_NOTE_MAX}
      value={note}
      isRequired={isNeeded}
      errorId={problemId}
      onChange={onChange}
    />
  );
}

interface AmountProps {
  readonly labelId: string;
  readonly value: string;
  readonly currency: WalletCurrency;
  readonly problemId?: string | undefined;
  readonly hint?: string;
  readonly onChange: (value: string) => void;
}

export function AmountField({ labelId, value, currency, problemId, hint, onChange }: AmountProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._(labelId)}
      suffix={i18n._(CURRENCY_IDS[currency])}
      errorId={problemId}
      {...(hint === undefined ? {} : { hint })}
      inputMode={WALLET_CURRENCY_DECIMALS[currency] === 0 ? 'numeric' : 'decimal'}
      autoComplete="off"
      dir="ltr"
      className="min-h-11"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

interface WalletFieldProps {
  readonly labelId: string;
  readonly wallets: readonly WalletView[];
  readonly chosen: string;
  readonly noneId?: string | undefined;
  readonly onChange: (walletId: string) => void;
}

export function WalletField({ labelId, wallets, chosen, noneId, onChange }: WalletFieldProps): ReactNode {
  const { i18n } = useLingui();
  const none = noneId === undefined ? [] : [{ value: NO_WALLET, label: i18n._(noneId) }];
  const choices = wallets.map(({ id, name }) => ({ value: id, label: name ?? i18n._('finance.default-wallet') }));
  return (
    <SelectField
      label={i18n._(labelId)}
      value={chosen}
      disabled={wallets.length === 0}
      choices={[...choices, ...none]}
      onChange={onChange}
    />
  );
}

interface DayFieldProps {
  readonly labelId: string;
  readonly value: string;
  readonly min?: string | undefined;
  readonly max?: string | undefined;
  readonly problemId?: string | undefined;
  readonly onChange: (day: string) => void;
}

export function DayField({ labelId, value, min, max, problemId, onChange }: DayFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1.5">
      <DateField
        label={i18n._(labelId)}
        value={value}
        min={min}
        max={max}
        onChange={(day = '') => {
          onChange(day);
        }}
      />
      <FieldProblem id={problemId} />
    </div>
  );
}

const TYPED_CATEGORIES = EXPENSE_CATEGORIES.filter(({ bookedBy }) => bookedBy === undefined);

interface CategoryFieldProps {
  readonly value: string;
  readonly problemId?: string | undefined;
  readonly onChange: (category: string) => void;
}

export function CategoryField({ value, problemId, onChange }: CategoryFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-1.5">
      <SelectField
        label={i18n._('finance.category')}
        value={value}
        choices={TYPED_CATEGORIES.map(({ key }) => ({ value: key, label: categoryLabelOf(key, i18n.locale) }))}
        onChange={onChange}
      />
      <FieldProblem id={problemId} />
    </div>
  );
}

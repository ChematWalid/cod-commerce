import { SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { DUE_METHODS, type DueMethod, WALLET_NAME_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import {
  type EntryFields as Asked,
  type EntryForm,
  type EntryProblems,
  NO_WALLET,
  type WalletChoices,
} from '../model/entry';
import { CurrencyField } from './currency-field';
import { AmountField, CategoryField, DayField, FieldProblem, NoteField, WalletField } from './money-fields';

export const METHOD_IDS: Readonly<Record<DueMethod, string>> = {
  cash: 'finance.method-cash',
  'bank-transfer': 'finance.method-bank-transfer',
  other: 'finance.method-other',
};

interface FieldsProps {
  readonly asked: Asked;
  readonly form: EntryForm;
  readonly choices: WalletChoices;
  readonly problems: EntryProblems;
  readonly onChange: (change: Partial<EntryForm>) => void;
}

function WalletFields({ asked, form, choices, problems, onChange }: FieldsProps): ReactNode {
  if (asked.wallet === undefined) return null;
  return (
    <div className="flex flex-wrap gap-4">
      <div className="grid gap-1.5">
        <WalletField
          {...asked.wallet}
          wallets={choices.from}
          chosen={form.walletId === NO_WALLET ? NO_WALLET : (choices.wallet?.id ?? '')}
          onChange={(walletId) => {
            onChange({ walletId });
          }}
        />
        <FieldProblem id={problems.wallet} />
      </div>
      {asked.target === true && (
        <div className="grid gap-1.5">
          <WalletField
            labelId="finance.into-wallet"
            wallets={choices.to}
            chosen={choices.target?.id ?? ''}
            onChange={(toWalletId) => {
              onChange({ toWalletId });
            }}
          />
          <FieldProblem id={problems.target} />
        </div>
      )}
    </div>
  );
}

function NameFields({ asked, form, problems, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {asked.name !== undefined && (
        <TextField
          label={i18n._(asked.name.labelId)}
          errorId={problems.name}
          maxLength={WALLET_NAME_MAX}
          autoComplete="off"
          className="min-h-11"
          value={form.name}
          onChange={(event) => {
            onChange({ name: event.target.value });
          }}
        />
      )}
      {asked.currency === true && (
        <CurrencyField
          value={form.currency}
          onChange={(currency) => {
            onChange({ currency });
          }}
        />
      )}
    </>
  );
}

function PaymentFields({ asked, form, problems, onChange }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {asked.method === true && (
        <SelectField
          label={i18n._('finance.method')}
          value={form.method}
          choices={DUE_METHODS.map((value) => ({ value, label: i18n._(METHOD_IDS[value]) }))}
          onChange={(value) => {
            onChange({ method: DUE_METHODS.find((method) => method === value) ?? form.method });
          }}
        />
      )}
      {asked.when === true && (
        <TextField
          type="datetime-local"
          label={i18n._('finance.when')}
          errorId={problems.when}
          className="min-h-11"
          value={form.occurredAt}
          onChange={(event) => {
            onChange({ occurredAt: event.target.value });
          }}
        />
      )}
    </>
  );
}

function CostFields({ asked, form, problems, onChange }: FieldsProps): ReactNode {
  return (
    <>
      {asked.category !== undefined && (
        <CategoryField
          value={form.category}
          onChange={(category) => {
            onChange({ category });
          }}
        />
      )}
      {asked.day !== undefined && (
        <DayField
          {...asked.day}
          value={form.day}
          problemId={problems.day}
          onChange={(day) => {
            onChange({ day });
          }}
        />
      )}
    </>
  );
}

export function EntryFields(props: FieldsProps): ReactNode {
  const { asked, form, choices, problems, onChange } = props;
  return (
    <>
      <NameFields {...props} />
      <WalletFields {...props} />
      {asked.amount !== undefined && (
        <AmountField
          labelId={asked.amount.labelId}
          value={form.amount}
          currency={choices.currency}
          problemId={problems.amount}
          onChange={(amount) => {
            onChange({ amount });
          }}
        />
      )}
      <CostFields {...props} />
      <PaymentFields {...props} />
      {asked.note !== undefined && (
        <NoteField
          note={form.note}
          isNeeded={asked.note === 'needed'}
          problemId={problems.note}
          onChange={(note) => {
            onChange({ note });
          }}
        />
      )}
    </>
  );
}

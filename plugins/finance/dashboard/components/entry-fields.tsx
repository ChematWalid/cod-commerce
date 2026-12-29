import { SelectField, TextField } from '@cod/plugin-merchant-shell/shell-api';
import {
  DUE_METHODS,
  type DueMethod,
  FINANCE_NOTE_MAX,
  WALLET_CURRENCY_DECIMALS,
  WALLET_NAME_MAX,
  type WalletCurrency,
  type WalletView,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import {
  type EntryFields as Asked,
  type EntryForm,
  type EntryProblems,
  NO_WALLET,
  type WalletChoices,
} from '../model/entry';

export const CURRENCY_IDS: Readonly<Record<WalletCurrency, string>> = {
  DZD: 'finance.currency-dzd',
  USD: 'finance.currency-usd',
  EUR: 'finance.currency-eur',
};
export const METHOD_IDS: Readonly<Record<DueMethod, string>> = {
  cash: 'finance.method-cash',
  'bank-transfer': 'finance.method-bank-transfer',
  other: 'finance.method-other',
};
const CURRENCIES = Object.keys(CURRENCY_IDS) as WalletCurrency[];

interface FieldsProps {
  readonly asked: Asked;
  readonly form: EntryForm;
  readonly choices: WalletChoices;
  readonly problems: EntryProblems;
  readonly onChange: (change: Partial<EntryForm>) => void;
}

function FieldProblem({ id }: { readonly id: string | undefined }): ReactNode {
  const { i18n } = useLingui();
  if (id === undefined) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._(id)}
    </p>
  );
}

interface NoteProps {
  readonly note: string;
  readonly isNeeded: boolean;
  readonly problemId?: string | undefined;
  readonly onChange: (note: string) => void;
}

export function NoteField({ note, isNeeded, problemId, onChange }: NoteProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._(isNeeded ? 'finance.note' : 'finance.note-optional')}</Label>
      <Textarea
        id={id}
        maxLength={FINANCE_NOTE_MAX}
        value={note}
        aria-required={isNeeded}
        aria-invalid={problemId === undefined ? undefined : true}
        aria-describedby={problemId === undefined ? undefined : `${id}-problem`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <div id={`${id}-problem`}>
        <FieldProblem id={problemId} />
      </div>
    </div>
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
          label={i18n._('finance.wallet-name')}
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
        <SelectField
          label={i18n._('finance.currency')}
          value={form.currency}
          choices={CURRENCIES.map((value) => ({ value, label: i18n._(CURRENCY_IDS[value]) }))}
          onChange={(value) => {
            onChange({ currency: CURRENCIES.find((currency) => currency === value) ?? form.currency });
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

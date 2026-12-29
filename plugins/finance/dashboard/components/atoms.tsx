import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { formatAmount, isolateLtr, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { useWords } from '../hooks/use-words';
import { HOME_CURRENCY, type Sign, signOf, sizeOf } from '../model/amount';

interface MoneyProps {
  readonly amount: string | number;
  readonly currency?: WalletCurrency;
}

export function Money({ amount, currency = HOME_CURRENCY }: MoneyProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="whitespace-nowrap tabular-nums">
      <LtrRun>{sizeOf(amount, currency, i18n.locale)}</LtrRun>
    </span>
  );
}

export function SignedMoney({ words, ...money }: MoneyProps & { readonly words: Readonly<Record<Sign, string>> }) {
  const { i18n } = useLingui();
  const sign = signOf(money.amount);
  const label = words[sign];
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1">
      {label !== '' && <span>{i18n._(label)}</span>}
      {(sign !== 'none' || label === '') && <Money {...money} />}
    </span>
  );
}

export const WALLET_BALANCE: Readonly<Record<Sign, string>> = { plus: '', minus: 'finance.below-zero-by', none: '' };
export const CARRIER_BALANCE: Readonly<Record<Sign, string>> = {
  plus: 'finance.owes-you',
  minus: 'finance.you-owe',
  none: 'finance.nothing-owed',
};
export const CARRIER_CHARGES: Readonly<Record<Sign, string>> = {
  plus: 'finance.you-owe',
  minus: 'finance.owes-you',
  none: 'finance.nothing-owed',
};
export const MONEY_FLOW: Readonly<Record<Sign, string>> = {
  plus: 'finance.flow-in',
  minus: 'finance.flow-out',
  none: '',
};

export function Count({ value }: { readonly value: number }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="tabular-nums">
      <LtrRun>{formatAmount(value, i18n.locale)}</LtrRun>
    </span>
  );
}

export function Name({ children }: { readonly children: string }): ReactNode {
  return <bdi className="[overflow-wrap:anywhere]">{children}</bdi>;
}

export function Day({ at }: { readonly at: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={at}>{formatDate(at, { dateStyle: 'medium' })}</time>;
}

export function OrderLink({ id, number }: { readonly id: string; readonly number: string | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link to={`/cod-orders/${id}`} className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2">
      {number === null ? i18n._('finance.open-order') : i18n._('finance.order', { number: isolateLtr(number) })}
    </Link>
  );
}

export function Problem({ error }: { readonly error: unknown }): ReactNode {
  const { sayError } = useWords();
  if (error === null) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {sayError(error)}
    </p>
  );
}

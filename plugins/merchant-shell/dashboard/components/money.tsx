import { HOME_CURRENCY, type Sign, signOf, sizeOf, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useFormats } from '../hooks/use-formats';
import { LtrRun } from './ltr-run';

interface MoneyProps {
  readonly amount: string | number;
  readonly currency?: WalletCurrency;
}

/** How much an amount is, without its sign. */
export function Money({ amount, currency = HOME_CURRENCY }: MoneyProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="whitespace-nowrap tabular-nums">
      <LtrRun>{sizeOf(amount, currency, i18n.locale)}</LtrRun>
    </span>
  );
}

/** An amount whose side of 0 is told in words, never by a minus alone. */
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

/** A day of the business. */
export function Day({ at }: { readonly at: string }): ReactNode {
  const { day } = useFormats();
  return <time dateTime={at}>{day(at)}</time>;
}

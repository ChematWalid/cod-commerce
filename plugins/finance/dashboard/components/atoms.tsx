import { ErrorText, OrderTextLink } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, type Sign } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useWords } from '../hooks/use-words';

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

export function OrderLink({ id, number }: { readonly id: string; readonly number: string | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <OrderTextLink orderId={id}>
      {number === null ? i18n._('finance.open-order') : i18n._('finance.order', { number: isolateLtr(number) })}
    </OrderTextLink>
  );
}

export function Problem({ error }: { readonly error: unknown }): ReactNode {
  const { sayError } = useWords();
  return error === null ? null : <ErrorText>{sayError(error)}</ErrorText>;
}

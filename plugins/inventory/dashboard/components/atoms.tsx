import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { formatAmount, formatDzdAmount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useWords } from '../hooks/use-words';
import type { Words } from '../model/words';

export function Units({ count, sign = '' }: { readonly count: number; readonly sign?: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="whitespace-nowrap tabular-nums">
      <LtrRun>{`${sign}${formatAmount(count, i18n.locale)}`}</LtrRun>
    </span>
  );
}

export function Money({ amount }: { readonly amount: number }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="whitespace-nowrap tabular-nums">{formatDzdAmount(amount, i18n.locale)}</bdi>;
}

export function ItemName({ children }: { readonly children: string }): ReactNode {
  return (
    <bdi dir="auto" className="[overflow-wrap:anywhere]">
      {children}
    </bdi>
  );
}

export function Sku({ sku }: { readonly sku: string }): ReactNode {
  if (sku === '') return null;
  return (
    <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
      <LtrRun>{sku}</LtrRun>
    </span>
  );
}

export function StoreName({ name }: { readonly name: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (name === null) return null;
  return (
    <span className="text-muted-foreground text-xs">
      {i18n._('inventory.store')} <ItemName>{name}</ItemName>
    </span>
  );
}

export function Said({ words }: { readonly words: Words }): ReactNode {
  return useWords().say(words);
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

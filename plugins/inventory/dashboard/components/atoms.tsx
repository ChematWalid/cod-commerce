import { ErrorText, LtrRun, NameText as ItemName } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount, type RowStoreView, type Words } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useWords } from '../hooks/use-words';

export { CountText as Units, NameText as ItemName } from '@cod/plugin-merchant-shell/shell-api';

export function Money({ amount }: { readonly amount: number }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="whitespace-nowrap tabular-nums">{formatDzdAmount(amount, i18n.locale)}</bdi>;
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

export function RowStore({ row }: { readonly row: RowStoreView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <StoreName name={row.storeName} />
      {row.isStoreArchived && (
        <span className="text-muted-foreground text-xs">{i18n._('inventory.store-archived')}</span>
      )}
    </>
  );
}

export function Said({ words }: { readonly words: Words }): ReactNode {
  return useWords().say(words);
}

export function Problem({ error }: { readonly error: unknown }): ReactNode {
  const { sayError } = useWords();
  if (error === null) return null;
  return <ErrorText>{sayError(error)}</ErrorText>;
}

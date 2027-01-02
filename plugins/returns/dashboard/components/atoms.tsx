import { isolateName, type ReturnRowItem } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';

/** A day in the dashboard's language. */
export function Day({ iso }: { readonly iso: string }): ReactNode {
  const { formatDate } = useLocalFormat();
  return <time dateTime={iso}>{formatDate(iso, { dateStyle: 'medium' })}</time>;
}

/** A product's name; a variant deleted without one still reads as something. */
export function ProductName({ label }: { readonly label: string | null }): ReactNode {
  const { i18n } = useLingui();
  return <bdi className="[overflow-wrap:anywhere]">{label ?? i18n._('returns.item-unnamed')}</bdi>;
}

export function FromPacks({ packs }: Pick<ReturnRowItem, 'packs'>): ReactNode {
  const { i18n } = useLingui();
  return packs.map(({ variantId, label, quantity }) => (
    <span key={variantId} className="text-muted-foreground block text-xs font-normal [overflow-wrap:anywhere]">
      {i18n._('returns.from-pack', { quantity, pack: isolateName(label ?? i18n._('returns.item-unnamed')) })}
    </span>
  ));
}

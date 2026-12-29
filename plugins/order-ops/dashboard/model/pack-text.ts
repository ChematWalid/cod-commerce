import { isolateLtr, isolateName } from '@cod/shared';
import type { I18nContext } from '@lingui/react';

type I18n = I18nContext['i18n'];

interface PackedGoods {
  readonly label: string | null;
  readonly quantity: number;
}

export function packedTextOf(i18n: I18n, contents: readonly PackedGoods[]): string {
  const units = contents.map(({ label, quantity }) =>
    i18n._('order-ops.pack-units', {
      units: isolateLtr(quantity),
      product: isolateName(label ?? i18n._('order-ops.detail-item-removed')),
    }),
  );
  return new Intl.ListFormat(i18n.locale, { type: 'conjunction' }).format(units);
}

import { formatDzdAmount, type StockTotalView } from '@cod/shared';
import { useLingui } from '@lingui/react';

export function useValueNotes() {
  const { i18n } = useLingui();
  return ({ value, unitsWithoutPrice = 0 }: StockTotalView): readonly (string | null)[] => [
    value === undefined ? null : i18n._('inventory.tile-value', { value: formatDzdAmount(Number(value), i18n.locale) }),
    unitsWithoutPrice === 0 ? null : i18n._('inventory.tile-without-price', { count: unitsWithoutPrice }),
  ];
}

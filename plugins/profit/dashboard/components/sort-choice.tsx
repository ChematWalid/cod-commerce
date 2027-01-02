import { ChoiceField } from '@cod/plugin-merchant-shell/shell-api';
import type { ProfitSort } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { SORT_IDS } from '../model/view-rows';

interface SortChoiceProps {
  readonly sorts: readonly ProfitSort[];
  readonly chosen: ProfitSort;
  readonly onChoose: (sort: ProfitSort | undefined) => void;
}

export function SortChoice({ sorts, chosen, onChoose }: SortChoiceProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ChoiceField
      label={i18n._('profit.sort')}
      value={chosen}
      choices={sorts.map((value) => ({ value, label: i18n._(SORT_IDS[value]) }))}
      onChange={onChoose}
    />
  );
}

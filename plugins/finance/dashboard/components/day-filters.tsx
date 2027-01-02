import { DayRangeFields } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface DayFiltersProps {
  readonly search: { readonly from?: string; readonly to?: string };
  readonly change: (change: { readonly from?: string | undefined } | { readonly to?: string | undefined }) => void;
}

export function DayFilters({ search: { from, to }, change }: DayFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const labels = { from: i18n._('finance.from'), to: i18n._('finance.to') };
  return <DayRangeFields labels={labels} from={from} to={to} onChange={change} />;
}

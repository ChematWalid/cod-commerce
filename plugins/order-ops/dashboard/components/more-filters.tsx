import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_LIST_DATE_PRESET_IDS, type OrderListDatePreset, type OrderListQuery } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Badge,
  Button,
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { DATE_PRESET_TEST_ID, FILTER_PANEL_TEST_ID, MORE_FILTERS_TEST_ID } from '../constants';
import { activeFilterCount } from '../model/order-filters';
import { type Choice, ChoiceField } from './filter-fields';
import { FilterPanel } from './filter-panel';

const DATE_LABEL_IDS: Readonly<Record<OrderListDatePreset, string>> = {
  '24h': 'order-ops.date-24h',
  '7d': 'order-ops.date-7d',
  '30d': 'order-ops.date-30d',
  '90d': 'order-ops.date-90d',
  '1y': 'order-ops.date-1y',
};

export interface MoreFiltersProps {
  readonly scope: StoreScope | null;
  readonly query: OrderListQuery;
  readonly customStatuses: readonly Choice[];
  readonly onChange: (change: Partial<OrderListQuery>) => void;
}

/** The one filter always in view: how far back the orders reach. */
export function DatePresetFilter({ query, onChange }: Pick<MoreFiltersProps, 'query' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={DATE_PRESET_TEST_ID} className="w-full sm:w-44">
      <ChoiceField
        label={i18n._('order-ops.filter-date')}
        anyLabel={i18n._('order-ops.date-any')}
        value={query.datePreset}
        choices={ORDER_LIST_DATE_PRESET_IDS.map((value) => ({ value, label: i18n._(DATE_LABEL_IDS[value]) }))}
        onChange={(datePreset) => {
          onChange({ datePreset });
        }}
      />
    </div>
  );
}

/** "More filters": a side panel with every other filter, opened from a button that counts the ones that are on. */
export function MoreFilters({ scope, query, customStatuses, onChange }: MoreFiltersProps): ReactNode {
  const { i18n } = useLingui();
  const active = activeFilterCount(query);
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" data-testid={MORE_FILTERS_TEST_ID} />}>
        {i18n._('order-ops.more-filters')}
        {active > 0 && <Badge variant="outline">{active}</Badge>}
      </SheetTrigger>
      <SheetContent data-testid={FILTER_PANEL_TEST_ID}>
        <SheetHeader>
          <SheetTitle>{i18n._('order-ops.more-filters')}</SheetTitle>
          <SheetDescription>{i18n._('order-ops.more-filters-hint')}</SheetDescription>
        </SheetHeader>
        <FilterPanel scope={scope} query={query} customStatuses={customStatuses} onChange={onChange} />
        <SheetFooter>
          <SheetClose render={<Button />}>{i18n._('order-ops.filters-done')}</SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

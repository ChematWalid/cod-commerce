import { ListSearch, ListToolbar, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_LIST_TEXT_MAX_LENGTH, type OrderListQuery } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useEffect, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import type { CustomStatusDto, OrderTabCountDto } from '../dto';
import { DEFAULT_ORDER_TAB } from '../model/order-list-search';
import { FilterChips } from './filter-chips';
import { DatePresetFilter, MoreFilters } from './more-filters';
import { OrderTabs } from './order-tabs';

interface OrdersToolbarProps {
  readonly scope: StoreScope | null;
  readonly customStatuses: readonly CustomStatusDto[];
  /** Controls that end the toolbar's row, such as Export. */
  readonly trailing?: ReactNode;
  readonly query: OrderListQuery;
  readonly counts: readonly OrderTabCountDto[] | undefined;
  /** `replace` keeps typing out of the browser history. */
  readonly onChange: (change: Partial<OrderListQuery>, options?: { readonly replace?: boolean }) => void;
}

/** The search box: typing is held for {@link SEARCH_DEBOUNCE_MS}, and follows the URL when it changes elsewhere. */
function DebouncedSearch({ query, onChange }: Pick<OrdersToolbarProps, 'query' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const applied = query.q ?? '';
  const [draft, setDraft] = useState(applied);
  useEffect(() => {
    setDraft(applied);
  }, [applied]);
  useEffect(() => {
    const text = draft.trim();
    if (text === applied) return undefined;
    const timer = setTimeout(() => {
      onChange({ q: text === '' ? undefined : text }, { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, applied, onChange]);
  return (
    <ListSearch
      label={i18n._('order-ops.search-orders')}
      maxLength={ORDER_LIST_TEXT_MAX_LENGTH}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
    />
  );
}

/** The tabs with their counts, a row of search, date preset and "More filters", and the chips of the filters on. */
export function OrdersToolbar({
  scope,
  customStatuses,
  query,
  counts,
  onChange,
  trailing,
}: OrdersToolbarProps): ReactNode {
  const orderStatuses = customStatuses.filter((status) => status.isActive && status.kind === 'order');
  return (
    <div className="grid grid-cols-1 gap-3">
      <OrderTabs
        tab={query.tab ?? DEFAULT_ORDER_TAB}
        counts={counts}
        onChange={(tab) => {
          onChange({ tab });
        }}
      />
      <ListToolbar>
        <DebouncedSearch query={query} onChange={onChange} />
        <DatePresetFilter query={query} onChange={onChange} />
        <MoreFilters
          scope={scope}
          query={query}
          customStatuses={orderStatuses.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={onChange}
        />
        {trailing}
      </ListToolbar>
      <FilterChips
        scope={scope}
        query={query}
        customStatusNames={new Map(customStatuses.map(({ id, name }) => [id, name]))}
        onChange={onChange}
      />
    </div>
  );
}

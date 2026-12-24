import { ListToolbar, LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  isolateLtr,
  ORDER_LIST_TEXT_MAX_LENGTH,
  RETURN_SORTS,
  RETURN_VIEWS,
  type ReturnView,
  type ReturnViewCount,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Tabs, TabsList, TabsTrigger, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useEffect, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import type { ChangeSearch } from '../hooks/use-returns-search';
import {
  DEFAULT_SORT,
  DEFAULT_VIEW,
  draftAfter,
  parseReturnsSearch,
  type ReturnsSearchState,
} from '../model/returns-search';
import { useProvinces, useReturnsCounts } from '../queries';
import { ANY_VALUE, DateField, SearchField, SelectField } from './fields';
import { ProductFilter } from './product-filter';
import { ScanReturns } from './scan-returns';

interface ToolbarProps {
  readonly scope: StoreScope | null;
  readonly search: ReturnsSearchState;
  readonly change: ChangeSearch;
}

export const VIEW_LABEL_IDS: Readonly<Record<ReturnView, string>> = {
  'to-process': 'returns.view-to-process',
  processed: 'returns.view-processed',
  all: 'returns.view-all',
};

/** The tabs with their counts. */
function ViewTabs({ scope, search, change }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const { formatNumber } = useLocalFormat();
  const counts = useReturnsCounts(scope, search);
  const countText = ({ count, capped }: ReturnViewCount): string =>
    capped ? isolateLtr(`${formatNumber(count)}+`) : formatNumber(count);
  return (
    <Tabs
      value={search.view ?? DEFAULT_VIEW}
      onValueChange={(next: string) => {
        change({ view: parseReturnsSearch({ view: next }).view });
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('returns.views')} className="h-auto! w-max">
          {RETURN_VIEWS.map((view) => {
            const found = counts.data?.find((entry) => entry.view === view);
            return (
              <TabsTrigger key={view} value={view} className="min-h-11 gap-2">
                {i18n._(VIEW_LABEL_IDS[view])}
                {found !== undefined && <LtrRun>{countText(found)}</LtrRun>}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
    </Tabs>
  );
}

/** Typing is held for {@link SEARCH_DEBOUNCE_MS}, and follows the URL when it changes elsewhere. */
function DebouncedSearch({ search, change }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const applied = search.q ?? '';
  const [draft, setDraft] = useState(applied);
  useEffect(() => {
    setDraft((current) => draftAfter(current, applied));
  }, [applied]);
  useEffect(() => {
    const text = draft.trim();
    if (text === applied) return undefined;
    const timer = setTimeout(() => {
      change({ q: text === '' ? undefined : text }, { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, applied, change]);
  return (
    <SearchField
      label={i18n._('returns.search')}
      maxLength={ORDER_LIST_TEXT_MAX_LENGTH}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
    />
  );
}

function Selects({ search, change }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const provinces = useProvinces();
  const isArabic = i18n.locale.startsWith('ar');
  const wilayas = (provinces.data ?? []).map(({ code, name, arabicName }) => ({
    value: code,
    label: isArabic ? arabicName : name,
  }));
  return (
    <>
      <SelectField
        label={i18n._('returns.filter-wilaya')}
        value={search.wilaya ?? ANY_VALUE}
        choices={[{ value: ANY_VALUE, label: i18n._('returns.any-wilaya') }, ...wilayas]}
        disabled={provinces.isPending}
        onChange={(value) => {
          change({ wilaya: value === ANY_VALUE ? undefined : value });
        }}
      />
      <SelectField
        label={i18n._('returns.sort')}
        value={search.sort ?? DEFAULT_SORT}
        choices={RETURN_SORTS.map((value) => ({ value, label: i18n._(`returns.sort-${value}`) }))}
        onChange={(value) => {
          change({ sort: parseReturnsSearch({ sort: value }).sort });
        }}
      />
    </>
  );
}

/** Tabs and scanning, then search and filters, all in the URL. */
export function Toolbar(props: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const { scope, search, change } = props;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ViewTabs {...props} />
        <ScanReturns scope={scope} />
      </div>
      <ListToolbar>
        <DebouncedSearch {...props} />
        <Selects {...props} />
        <DateField
          label={i18n._('returns.opened-from')}
          value={search.dateFrom}
          max={search.dateTo}
          onChange={(dateFrom) => {
            change({ dateFrom });
          }}
        />
        <DateField
          label={i18n._('returns.opened-to')}
          value={search.dateTo}
          min={search.dateFrom}
          onChange={(dateTo) => {
            change({ dateTo });
          }}
        />
        <ProductFilter
          scope={scope}
          productId={search.productId}
          onChange={(productId) => {
            change({ productId });
          }}
        />
      </ListToolbar>
    </div>
  );
}

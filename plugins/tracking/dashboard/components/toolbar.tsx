import {
  DateField,
  ListSearch,
  ListToolbar,
  LtrRun,
  SelectField,
  type StoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, ORDER_LIST_TEXT_MAX_LENGTH, PAYOUT_FILTERS, type TrackingViewCount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Checkbox, Label, Tabs, TabsList, TabsTrigger, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import type { ChangeSearch } from '../hooks/use-tracking-search';
import { PAYOUT_LABEL_IDS, VIEW_LABEL_IDS } from '../model/statuses';
import { DEFAULT_VIEW, parseTrackingSearch, type TrackingSearch } from '../model/tracking-search';
import { useCarrierOptions, useTrackingCounts } from '../queries';
import { ANY_VALUE } from './fields';
import { MoreFilters } from './more-filters';

interface ToolbarProps {
  readonly scope: StoreScope | null;
  readonly search: TrackingSearch;
  readonly change: ChangeSearch;
  /** Whether the caller may read the carrier accounts the filter offers. */
  readonly canFilterCarriers: boolean;
  readonly canFilterPayouts: boolean;
  readonly trailing?: ReactNode;
}

/** The tabs with their counts: which parcels the page is about. */
function ViewTabs({ scope, search, change }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const { formatNumber } = useLocalFormat();
  const counts = useTrackingCounts(scope, search);
  const countText = (found: TrackingViewCount): string =>
    found.capped
      ? i18n._('tracking.count-capped', { count: isolateLtr(`${formatNumber(found.count)}+`) })
      : formatNumber(found.count);
  return (
    <Tabs
      value={search.view ?? DEFAULT_VIEW}
      onValueChange={(next: string) => {
        change({ view: parseTrackingSearch({ view: next }).view });
      }}
    >
      {/* One row that scrolls on a phone: wrapped tabs spill over the search box. */}
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('tracking.views')} className="h-auto! w-max">
          {Object.entries(VIEW_LABEL_IDS).map(([view, labelId]) => {
            const found = counts.data?.find((entry) => entry.view === view);
            return (
              <TabsTrigger key={view} value={view} className="min-h-11 gap-2">
                {i18n._(labelId)}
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
    setDraft(applied);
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
    <ListSearch
      label={i18n._('tracking.search')}
      maxLength={ORDER_LIST_TEXT_MAX_LENGTH}
      value={draft}
      onChange={(event) => {
        setDraft(event.target.value);
      }}
    />
  );
}

function LateToggle({ search, change }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="flex min-h-11 items-center gap-2">
      <Checkbox
        id={id}
        checked={search.late === true}
        onCheckedChange={(on) => {
          change({ late: on ? true : undefined });
        }}
      />
      <Label htmlFor={id} className="min-h-11 content-center">
        {i18n._('tracking.only-late')}
      </Label>
    </div>
  );
}

function FilterSelects({ scope, search, change, canFilterCarriers, canFilterPayouts }: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const carriers = useCarrierOptions(scope, canFilterCarriers);
  const any = { value: ANY_VALUE, label: i18n._('tracking.any') };
  const picked = (value: string): string | undefined => (value === ANY_VALUE ? undefined : value);
  return (
    <>
      {carriers.data !== undefined && (
        <SelectField
          label={i18n._('tracking.filter-carrier')}
          value={search.carrier ?? ANY_VALUE}
          choices={[any, ...carriers.data.map(({ id, name }) => ({ value: id, label: name }))]}
          onChange={(value) => {
            change({ carrier: picked(value) });
          }}
        />
      )}
      {canFilterPayouts && (
        <SelectField
          label={i18n._('tracking.filter-payout')}
          value={search.payout ?? ANY_VALUE}
          choices={[any, ...PAYOUT_FILTERS.map((value) => ({ value, label: i18n._(PAYOUT_LABEL_IDS[value]) }))]}
          onChange={(value) => {
            change({ payout: parseTrackingSearch({ payout: value }).payout });
          }}
        />
      )}
    </>
  );
}

/** Tabs, then search and filters, all in the URL. */
export function Toolbar(props: ToolbarProps): ReactNode {
  const { i18n } = useLingui();
  const { search, change, trailing } = props;
  return (
    <div className="grid grid-cols-1 gap-3">
      <ViewTabs {...props} />
      <ListToolbar>
        <DebouncedSearch {...props} />
        <FilterSelects {...props} />
        <DateField
          label={i18n._('tracking.dispatched-from')}
          value={search.dateFrom}
          onChange={(dateFrom) => {
            change({ dateFrom });
          }}
        />
        <DateField
          label={i18n._('tracking.dispatched-to')}
          value={search.dateTo}
          onChange={(dateTo) => {
            change({ dateTo });
          }}
        />
        <LateToggle {...props} />
        <MoreFilters scope={props.scope} search={search} change={change} />
        {trailing}
      </ListToolbar>
    </div>
  );
}

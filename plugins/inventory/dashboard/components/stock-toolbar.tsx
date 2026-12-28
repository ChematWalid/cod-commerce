import { ListToolbar } from '@cod/plugin-merchant-shell/shell-api';
import { STOCK_SEARCH_MAX, STOCK_STATUSES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Input, Label, Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import { type ReactNode, useEffect, useId, useState } from 'react';
import type { SearchState } from '../hooks/use-search-state';
import { useSettledText } from '../hooks/use-settled-text';
import type { StockStores } from '../hooks/use-stock-stores';
import { STATUS_LABEL_IDS } from '../model/entry-view';
import type { StockSearch } from '../model/stock-search';
import { StoreField } from './store-field';

const EVERY_STATUS = 'every';

function StatusTabs({ search, change }: SearchState<StockSearch>): ReactNode {
  const { i18n } = useLingui();
  return (
    <Tabs
      value={search.status ?? EVERY_STATUS}
      onValueChange={(next: string) => {
        change({ status: STOCK_STATUSES.find((status) => status === next) });
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('inventory.statuses')} className="h-auto! w-max">
          <TabsTrigger value={EVERY_STATUS} className="min-h-11">
            {i18n._('inventory.status-every')}
          </TabsTrigger>
          {STOCK_STATUSES.map((status) => (
            <TabsTrigger key={status} value={status} className="min-h-11">
              {i18n._(STATUS_LABEL_IDS[status])}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

function StockSearchField({ search, change }: SearchState<StockSearch>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const applied = search.q ?? '';
  const [draft, setDraft] = useState(applied);
  const [lastApplied, setLastApplied] = useState(applied);
  const settled = useSettledText(draft).trim();
  if (lastApplied !== applied) {
    setLastApplied(applied);
    if (draft.trim() !== applied) setDraft(applied);
  }
  useEffect(() => {
    if (settled === draft.trim() && settled !== applied) change({ q: settled || undefined }, { replace: true });
  }, [settled, draft, applied, change]);
  return (
    <div className="grid w-full gap-1 sm:w-64">
      <Label htmlFor={id}>{i18n._('inventory.search')}</Label>
      <Input
        id={id}
        type="search"
        className="min-h-11"
        maxLength={STOCK_SEARCH_MAX}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
    </div>
  );
}

export function StockToolbar({
  stores,
  ...state
}: SearchState<StockSearch> & { readonly stores: StockStores }): ReactNode {
  return (
    <div className="grid grid-cols-1 gap-3">
      <StatusTabs {...state} />
      <ListToolbar>
        <StockSearchField {...state} />
        <StoreField
          stores={stores}
          choice={state.search.stores}
          onChange={(choice) => {
            state.change({ stores: choice });
          }}
        />
      </ListToolbar>
    </div>
  );
}

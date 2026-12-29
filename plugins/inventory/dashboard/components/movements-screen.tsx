import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { MOVEMENTS_PAGE_TEST_ID, STOCK_KEYS } from '../constants';
import { usePageStep } from '../hooks/use-page-step';
import { type SearchState, useMovementsSearch } from '../hooks/use-search-state';
import { useLocationChoices } from '../hooks/use-locations';
import { useStockStores } from '../hooks/use-stock-stores';
import { isNarrowed, movementsParamsOf, type MovementsSearch, NO_FILTERS } from '../model/movements-search';
import { useMovements } from '../queries';
import { LoadError, LoadingRows, NoMatch, Pages } from './list-states';
import { MovementsFilters } from './movements-filters';
import { MovementsList } from './movements-list';

const NOTHING_HELD: ReadonlySet<string> = new Set();

interface MovementsBodyProps extends SearchState<MovementsSearch> {
  readonly page: ReturnType<typeof useMovements>;
  readonly storeNameOf: (storeId: string) => string | null;
}

function NoMovement({ search, change }: SearchState<MovementsSearch>): ReactNode {
  const { i18n } = useLingui();
  if (!isNarrowed(search)) {
    return (
      <EmptyState title={i18n._('inventory.no-movement-title')} description={i18n._('inventory.no-movement-body')} />
    );
  }
  return (
    <NoMatch
      onClear={() => {
        change(NO_FILTERS);
      }}
    />
  );
}

function MovementsBody({ page, search, change, storeNameOf }: MovementsBodyProps): ReactNode {
  const step = usePageStep(page, { search, change });
  const retry = () => void page.refetch();
  if (page.isError && page.data === undefined) return <LoadError error={page.error} onRetry={retry} />;
  if (page.data === undefined) return <LoadingRows />;
  const { items, pageInfo } = page.data;
  if (step === 'wait' || step === 'first-page') return <LoadingRows />;
  if (step === 'empty') return <NoMovement search={search} change={change} />;
  return (
    <div aria-busy={page.isFetching} className="grid grid-cols-1 gap-4">
      {page.isError && <LoadError error={page.error} onRetry={retry} />}
      <MovementsList entries={items} storeNameOf={storeNameOf} />
      <Pages pageInfo={pageInfo} isBusy={page.isFetching} onPage={change} />
    </div>
  );
}

export function MovementsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useMovementsSearch();
  const held = useHeldPermissions(scope);
  const stores = useStockStores(scope?.storeId, state.search.stores);
  const { storeIds } = stores;
  const locations = useLocationChoices(scope, stores.choice === undefined ? held : NOTHING_HELD);
  const page = useMovements(scope, storeIds === null ? null : movementsParamsOf(state.search, storeIds));
  return (
    <div data-testid={MOVEMENTS_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      <MovementsFilters
        {...state}
        scope={scope}
        stores={stores}
        locations={locations}
        mayPick={held.has(STOCK_KEYS.viewProducts)}
        itemName={page.isPlaceholderData ? undefined : page.data?.items[0]?.itemName}
      />
      <MovementsBody {...state} page={page} storeNameOf={stores.nameOf} />
    </div>
  );
}

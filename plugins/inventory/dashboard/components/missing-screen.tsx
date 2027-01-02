import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { MISSING_PAGE_TEST_ID, STOCK_KEYS } from '../constants';
import { useMissingSearch } from '../hooks/use-search-state';
import { useStockStores } from '../hooks/use-stock-stores';
import { kindOf, missingParamsOf } from '../model/missing-search';
import { ALL_STORES } from '../model/url-state';
import { useMissingUnits } from '../queries';
import { MissingBody } from './missing-body';
import { MissingToolbar } from './missing-toolbar';
import { MissingTotals } from './missing-totals';

export function MissingScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { i18n } = useLingui();
  const state = useMissingSearch();
  const stores = useStockStores(scope?.storeId, state.search.stores, STOCK_KEYS.viewMissing);
  const settling = useStockStores(scope?.storeId, state.search.stores, STOCK_KEYS.settleMissing);
  const page = useMissingUnits(scope, missingParamsOf(state.search, scope?.storeId));
  return (
    <div data-testid={MISSING_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      <p className="text-muted-foreground max-w-prose text-sm">{i18n._('inventory.missing-hint')}</p>
      <MissingToolbar {...state} stores={stores} storeCount={page.data?.storeCount} />
      <MissingTotals {...state} totals={page.data?.totals ?? []} />
      <MissingBody
        key={kindOf(state.search)}
        {...state}
        scope={scope}
        page={page}
        actions={{
          reach: {
            activeStoreId: scope?.storeId,
            settleStoreIds: new Set(settling.stores.map(({ id }) => id)),
          },
          showsStores: state.search.stores === ALL_STORES,
          onSwitch: stores.switchTo,
        }}
      />
    </div>
  );
}

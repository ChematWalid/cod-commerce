import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { MISSING_PAGE_TEST_ID, STOCK_KEYS } from '../constants';
import { useMissingSearch } from '../hooks/use-search-state';
import { useStockStores } from '../hooks/use-stock-stores';
import { kindOf, missingParamsOf } from '../model/missing-search';
import { useMissingUnits } from '../queries';
import { MissingBody } from './missing-body';
import { MissingToolbar } from './missing-toolbar';
import { MissingTotals } from './missing-totals';

export function MissingScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { i18n } = useLingui();
  const state = useMissingSearch();
  const held = useHeldPermissions(scope);
  const stores = useStockStores(scope?.storeId, state.search.stores, STOCK_KEYS.viewMissing);
  const settling = useStockStores(scope?.storeId, state.search.stores, STOCK_KEYS.settleMissing);
  const { storeIds } = stores;
  const page = useMissingUnits(scope, storeIds === null ? null : missingParamsOf(state.search, storeIds));
  return (
    <div data-testid={MISSING_PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      <p className="text-muted-foreground max-w-prose text-sm">{i18n._('inventory.missing-hint')}</p>
      <MissingToolbar {...state} stores={stores} />
      <MissingTotals {...state} totals={page.data?.totals ?? []} />
      <MissingBody
        key={kindOf(state.search)}
        {...state}
        scope={scope}
        held={held}
        page={page}
        actions={{
          reach: {
            activeStoreId: scope?.storeId,
            settlesHere: held.has(STOCK_KEYS.settleMissing),
            settleStoreIds: new Set(settling.stores.map(({ id }) => id)),
          },
          storeNameOf: stores.nameOf,
          onSwitch: stores.switchTo,
        }}
      />
    </div>
  );
}

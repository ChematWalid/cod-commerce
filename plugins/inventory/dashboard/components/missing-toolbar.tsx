import { ListToolbar } from '@cod/plugin-merchant-shell/shell-api';
import { MISSING_KINDS, type MissingKind } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Tabs, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { SearchState } from '../hooks/use-search-state';
import { kindOf, type MissingSearch } from '../model/missing-search';
import { StoreField, type StoreFieldProps } from './store-field';

const KIND_LABEL_IDS: Readonly<Record<MissingKind, string>> = {
  missing: 'inventory.kind-missing',
  'written-off': 'inventory.kind-written-off',
};

function KindTabs({ search, change }: SearchState<MissingSearch>): ReactNode {
  const { i18n } = useLingui();
  return (
    <Tabs
      value={kindOf(search)}
      onValueChange={(next: string) => {
        change({ kind: MISSING_KINDS.find((kind) => kind === next) });
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('inventory.kinds')} className="h-auto! w-max">
          {MISSING_KINDS.map((kind) => (
            <TabsTrigger key={kind} value={kind} className="min-h-11">
              {i18n._(KIND_LABEL_IDS[kind])}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

export function MissingToolbar({
  stores,
  storeCount,
  ...state
}: SearchState<MissingSearch> & Pick<StoreFieldProps, 'stores' | 'storeCount'>): ReactNode {
  return (
    <div className="grid grid-cols-1 gap-3">
      <KindTabs {...state} />
      <ListToolbar>
        <StoreField
          stores={stores}
          storeCount={storeCount}
          onChange={(choice) => {
            state.change({ stores: choice });
          }}
        />
      </ListToolbar>
    </div>
  );
}

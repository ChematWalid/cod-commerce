import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { STOCK_KEYS } from '../constants';
import type { SearchState } from '../hooks/use-search-state';
import { isNarrowed, NO_FILTERS, type StockSearch } from '../model/stock-search';
import { type OpenSizes, withToggled } from '../model/stock-view';
import type { useStockList } from '../queries';
import { LoadError, LoadingRows, NoMatch, Pages } from './list-states';
import { StockList } from './stock-list';
import type { RowActions } from './variant-actions';

interface StockRowsProps extends SearchState<StockSearch> {
  readonly list: ReturnType<typeof useStockList>;
  readonly actions: RowActions;
}

function NothingCounted({ mayAdd, onAdd }: { readonly mayAdd: boolean; readonly onAdd: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-center gap-3">
      <EmptyState title={i18n._('inventory.empty-title')} description={i18n._('inventory.empty-body')} />
      {mayAdd && <TapButton onClick={onAdd}>{i18n._('inventory.add')}</TapButton>}
    </div>
  );
}

function EverySizeToggle({ isOpen, onToggle }: { readonly isOpen: boolean; readonly onToggle: () => void }) {
  const { i18n } = useLingui();
  return (
    <div>
      <TapButton variant="outline" onClick={onToggle}>
        {i18n._(isOpen ? 'inventory.hide-every-size' : 'inventory.show-every-size')}
      </TapButton>
    </div>
  );
}

function StockRows({ list, search, change, actions }: StockRowsProps): ReactNode {
  const narrowed = isNarrowed(search);
  const [open, setOpen] = useState<OpenSizes | null>(null);
  const openSizes = open ?? { byDefault: narrowed, toggled: new Set<string>() };
  if (list.data === undefined) return null;
  const { items } = list.data;
  return (
    <>
      {items.some(({ variants }) => variants.length > 1) && (
        <EverySizeToggle
          isOpen={openSizes.byDefault}
          onToggle={() => {
            setOpen({ byDefault: !openSizes.byDefault, toggled: new Set() });
          }}
        />
      )}
      <StockList
        products={items}
        hasSums={!narrowed}
        openSizes={openSizes}
        onToggle={(productId) => {
          setOpen(withToggled(openSizes, productId));
        }}
        actions={actions}
      />
      <Pages
        cursor={search.cursor}
        nextCursor={list.data.nextCursor}
        isBusy={list.isFetching}
        onCursor={(cursor) => {
          change({ cursor });
        }}
      />
    </>
  );
}

function NothingToShow({ search, change, held }: SearchState<StockSearch> & { readonly held: ReadonlySet<string> }) {
  if (isNarrowed(search)) {
    return (
      <NoMatch
        onClear={() => {
          change(NO_FILTERS);
        }}
      />
    );
  }
  return (
    <NothingCounted
      mayAdd={held.has(STOCK_KEYS.add)}
      onAdd={() => {
        change({ panel: 'add' });
      }}
    />
  );
}

export function StockResults({ list, search, change, actions }: StockRowsProps): ReactNode {
  const retry = () => void list.refetch();
  if (list.data === undefined) {
    return list.isError ? <LoadError error={list.error} onRetry={retry} /> : <LoadingRows />;
  }
  const isEmpty = list.data.items.length === 0;
  if (isEmpty && list.isPlaceholderData) return <LoadingRows />;
  if (isEmpty && search.cursor === undefined) {
    return <NothingToShow search={search} change={change} held={actions.held} />;
  }
  return (
    <div aria-busy={list.isFetching} className="grid grid-cols-1 gap-4">
      {list.isError && <LoadError error={list.error} onRetry={retry} />}
      <StockRows key={String(isNarrowed(search))} {...{ list, search, change, actions }} />
    </div>
  );
}

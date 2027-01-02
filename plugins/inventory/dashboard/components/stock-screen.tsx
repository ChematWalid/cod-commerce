import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { STOCK_KEYS, STOCK_PAGE_TEST_ID } from '../constants';
import { type SearchState, useStockSearch } from '../hooks/use-search-state';
import { type StockStores, useStockStores } from '../hooks/use-stock-stores';
import { type StockPanel, type StockSearch, stockParamsOf } from '../model/stock-search';
import { itemNowOf } from '../model/stock-view';
import { useStockList, useStockSummary } from '../queries';
import { AddPanel } from './add-panel';
import type { OpenDialog } from './dialog-props';
import { ItemDialogs } from './item-dialogs';
import { SheetPanel } from './sheet-panel';
import { StockActions } from './stock-actions';
import { StockResults } from './stock-results';
import { StockTiles } from './stock-tiles';
import { StockToolbar } from './stock-toolbar';
import type { RowActions } from './variant-actions';

interface ScreenProps extends SearchState<StockSearch> {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
}

function useRowActions(props: ScreenProps & { readonly stores: StockStores }, page: RefObject<HTMLDivElement | null>) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const actions: RowActions = {
    held: props.held,
    activeStoreId: props.scope?.storeId,
    heldElsewhere: props.stores.heldElsewhere,
    storesChoice: props.stores.choice,
    storeNameOf: props.stores.nameOf,
    onSwitch: props.stores.switchTo,
    onOpen: (kind, item) => {
      setDialog({ dialog: kind, item });
    },
  };
  const close = (): void => {
    setDialog(null);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) page.current?.focus();
    });
  };
  return { actions, dialog, close };
}

function StockOverview(props: ScreenProps): ReactNode {
  const { scope, held, search, change } = props;
  const page = useRef<HTMLDivElement>(null);
  const stores = useStockStores(scope?.storeId, search.stores);
  const { storeIds } = stores;
  const summary = useStockSummary(scope, storeIds === null ? null : { storeIds });
  const list = useStockList(scope, storeIds === null ? null : stockParamsOf(search, storeIds));
  const { actions, dialog, close } = useRowActions({ ...props, stores }, page);
  const opened = dialog && { ...dialog, item: itemNowOf(list.data?.items ?? [], dialog.item) };
  return (
    <div ref={page} tabIndex={-1} className="grid grid-cols-1 gap-4 outline-none">
      <StockActions
        scope={scope}
        held={held}
        isEveryStore={stores.choice !== undefined}
        onPanel={(panel) => {
          change({ panel });
        }}
      />
      <StockTiles summary={summary} />
      <StockToolbar search={search} change={change} stores={stores} />
      <StockResults list={list} search={search} change={change} actions={actions} />
      {opened !== null && <ItemDialogs open={opened} scope={scope} held={held} onClose={close} />}
    </div>
  );
}

const shownPanel = (panel: StockPanel | undefined, held: ReadonlySet<string>): StockPanel | null => {
  if (panel === 'add' && held.has(STOCK_KEYS.add)) return 'add';
  return panel === 'sheet' && held.has(STOCK_KEYS.import) ? 'sheet' : null;
};

function useFocusOnReturn(panel: StockPanel | null) {
  const page = useRef<HTMLDivElement>(null);
  const lastPanel = useRef(panel);
  useEffect(() => {
    if (lastPanel.current !== null && panel === null) page.current?.focus();
    lastPanel.current = panel;
  }, [panel]);
  return page;
}

export function StockScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const { search, change } = useStockSearch();
  const held = useHeldPermissions(scope);
  const panel = shownPanel(search.panel, held);
  const page = useFocusOnReturn(panel);
  const back = (): void => {
    change({ panel: undefined });
  };
  return (
    <div ref={page} tabIndex={-1} data-testid={STOCK_PAGE_TEST_ID} className="@container outline-none">
      {panel === 'add' && <AddPanel scope={scope} held={held} onBack={back} />}
      {panel === 'sheet' && <SheetPanel scope={scope} onBack={back} />}
      {panel === null && <StockOverview {...{ scope, held, search, change }} />}
    </div>
  );
}

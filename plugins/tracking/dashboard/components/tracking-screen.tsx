import { Pager, type StoreScope, TapButton, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useRef, useState } from 'react';
import { DISPATCH_KEY, ORDERS_VIEW_ALL_KEY, PAGE_TEST_ID, PRINT_KEY, UPDATE_KEY, VIEW_ALL_KEY } from '../constants';
import { useParcelActions } from '../hooks/use-parcel-actions';
import { usePlaceNames } from '../hooks/use-place-names';
import { useSelection } from '../hooks/use-selection';
import { type ChangeSearch, useTrackingSearch } from '../hooks/use-tracking-search';
import { offersPayoutFilter } from '../model/payout';
import { apiParamsOf, isNarrowed, type TrackingSearch } from '../model/tracking-search';
import { useLabelStatuses, useTrackingList } from '../queries';
import { BulkBar } from './bulk-bar';
import { EmptyList, LoadError, LoadingRows } from './list-states';
import { type PageDialog, PageDialogs } from './page-dialogs';
import { numberOf } from './parcel-cells';
import { ParcelDrawer } from './parcel-drawer';
import { ParcelList, type ParcelListProps } from './parcel-list';
import { Toolbar } from './toolbar';

interface ListBodyProps extends Omit<ParcelListProps, 'rows' | 'place'> {
  readonly list: ReturnType<typeof useTrackingList>;
  readonly search: TrackingSearch;
  readonly change: ChangeSearch;
  readonly clear: () => void;
}

/** Loading, error, empty and the rows; the rows shown stay, marked busy, while the next answer loads. */
function ListBody({ list, search, change, clear, ...rows }: ListBodyProps): ReactNode {
  const place = usePlaceNames(list.data?.items.map((row) => row.wilayaCode) ?? []);
  if (list.isError && list.data === undefined) {
    return <LoadError error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.data === undefined) return <LoadingRows />;
  if (list.data.items.length === 0) return <EmptyList narrowed={isNarrowed(search)} onClear={clear} />;
  return (
    <div aria-busy={list.isFetching} className="grid grid-cols-1 gap-4">
      <ParcelList {...rows} rows={list.data.items} place={place} />
      <Pager
        labelId="tracking.pager"
        previousId="tracking.previous"
        nextId="tracking.next"
        pageInfo={list.data.pageInfo}
        busy={list.isFetching}
        onPrevious={(before) => {
          change({ before, after: undefined });
        }}
        onNext={(after) => {
          change({ after, before: undefined });
        }}
      />
    </div>
  );
}

function useScreen(scope: StoreScope | null) {
  const { search, change, clear } = useTrackingSearch();
  const list = useTrackingList(scope, search);
  const held = useHeldPermissions(scope);
  const listKey = scope === null ? '' : JSON.stringify(apiParamsOf(search, scope.storeId));
  const selection = useSelection(listKey);
  const rows = list.data?.items ?? [];
  const ticked = rows.filter((row) => selection.ids.has(row.id));
  return {
    search,
    change,
    clear,
    list,
    held,
    selection,
    pageIds: rows.map((row) => row.id),
    ticked: new Map(ticked.map((row) => [row.id, numberOf(row)])),
  };
}

interface ScreenState extends ReturnType<typeof useScreen> {
  readonly scope: StoreScope | null;
  readonly setDialog: (dialog: PageDialog | null) => void;
  readonly actions: ReturnType<typeof useParcelActions>;
}

function ScreenToolbar({ scope, search, change, list, held, pageIds, setDialog }: ScreenState): ReactNode {
  const { i18n } = useLingui();
  return (
    <Toolbar
      scope={scope}
      search={search}
      change={change}
      canFilterCarriers={held.has(DISPATCH_KEY)}
      canFilterPayouts={offersPayoutFilter(list.data, search)}
      trailing={
        held.has(VIEW_ALL_KEY) &&
        held.has(ORDERS_VIEW_ALL_KEY) && (
          <TapButton
            variant="outline"
            onClick={() => {
              setDialog({ type: 'export', pageIds });
            }}
          >
            {i18n._('tracking.export')}
          </TapButton>
        )
      }
    />
  );
}

/** The bulk actions of the ticked parcels, while any is ticked. */
function ScreenBulkBar({ scope, held, ticked, selection, actions, setDialog }: ScreenState): ReactNode {
  const labels = useLabelStatuses(scope);
  if (ticked.size === 0) return null;
  return (
    <BulkBar
      numbers={ticked}
      canDispatch={held.has(DISPATCH_KEY)}
      canPrint={held.has(PRINT_KEY)}
      canLabel={held.has(UPDATE_KEY) && (labels.data?.length ?? 0) > 0}
      actions={actions}
      onDialog={setDialog}
      onClear={selection.clear}
    />
  );
}

/** The open dialog, inside the parcel's drawer while one is open. */
function ScreenDialogs(state: ScreenState & { readonly dialog: PageDialog | null }): ReactNode {
  const { scope, search, change, actions, dialog, setDialog } = state;
  const heading = useRef<HTMLHeadingElement>(null);
  const close = () => {
    setDialog(null);
  };
  const dialogs = { scope, search, dialog, actions, heading, onClose: close };
  const { orderId } = search;
  if (orderId === undefined) return <PageDialogs {...dialogs} />;
  return (
    <ParcelDrawer
      {...dialogs}
      key={orderId}
      orderId={orderId}
      onDialog={setDialog}
      onCloseDrawer={() => {
        close();
        change({ orderId: undefined });
      }}
    />
  );
}

/** The tracking list of the active store, the ticked parcels' actions and the open parcel's drawer. */
export function TrackingScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const screen = useScreen(scope);
  const { search, change } = screen;
  const actions = useParcelActions(scope);
  const [dialog, setDialog] = useState<PageDialog | null>(null);
  const state = { ...screen, scope, setDialog, actions };
  return (
    <div data-testid={PAGE_TEST_ID} className="@container grid grid-cols-1 gap-4">
      <ScreenToolbar {...state} />
      <ListBody
        list={screen.list}
        search={search}
        change={change}
        clear={screen.clear}
        ticked={screen.selection.ids}
        onTick={screen.selection.tick}
        onOpen={(id) => {
          change({ orderId: id });
        }}
      />
      <ScreenBulkBar {...state} />
      <ScreenDialogs {...state} dialog={dialog} />
    </div>
  );
}

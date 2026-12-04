import {
  ACTIVE_STORE_ALIAS,
  ConfirmDeleteDialog,
  storePathFor,
  useActiveStore,
  useHeldPermissions,
  useStoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import type { HeldDeviceView, HeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useNavigate } from '@tanstack/react-router';
import {
  ActionBarItem,
  Button,
  FullWidthPageBlock,
  Page,
  PageActionBar,
  PageLayout,
  PageTitle,
} from '@vendure/dashboard';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { DeviceList, HeldList, rowsOf } from '../components/held-bodies';
import { HeldToolbar, type StoreOption } from '../components/held-toolbar';
import { DISCARD_ALL_TEST_ID, HELD_BLOCK_ID, HELD_PAGE_ID, MANAGE_SPAM_KEY, SPAM_SETTINGS_PATH } from '../constants';
import { useHeldActions } from '../hooks/use-held-actions';
import { devicesQueryOf, heldFilterOf, type HeldListState, INITIAL_HELD_STATE } from '../model/held-list-state';
import { useSpamPages, useSpamSummary, useStoreNames } from '../queries';

/** The stores of the filter: those the caller reviews, with their names and held counts. */
function useStoreOptions(): { readonly options: readonly StoreOption[]; readonly names: ReadonlyMap<string, string> } {
  const summary = useSpamSummary();
  const names = useStoreNames();
  const options = (summary.data?.stores ?? []).map(({ storeId, heldCount }) => ({
    id: storeId,
    name: names.get(storeId) ?? storeId,
    heldCount,
  }));
  return { options, names };
}

/** The confirmations of Discard all and Discard N and block device. */
function Confirmations({ actions }: { readonly actions: ReturnType<typeof useHeldActions> }): ReactNode {
  return (
    <>
      <ConfirmDeleteDialog
        item={actions.confirmingAll ? 'all' : null}
        nameOf={() => ''}
        messageIds={{
          title: 'spam.discard-all-title',
          body: 'spam.discard-all-body',
          cancel: 'spam.cancel',
          confirm: 'spam.action-discard-all',
        }}
        pending={actions.busy}
        onConfirm={actions.discardAll}
        onClose={() => {
          actions.setConfirmingAll(false);
        }}
      />
      <ConfirmDeleteDialog<HeldDeviceView>
        item={actions.blocking}
        nameOf={(view) => String(view.heldCount)}
        messageIds={{
          title: 'spam.block-device-title',
          body: 'spam.block-device-body',
          cancel: 'spam.cancel',
          confirm: 'spam.action-block-device',
        }}
        pending={actions.busy}
        onConfirm={actions.discardAndBlock}
        onClose={() => {
          actions.setBlocking(null);
        }}
      />
    </>
  );
}

/** Discard all (managers, when the list shows rows), in the title row; the page bar keeps one action on a phone. */
function TitleActions(props: { readonly canManage: boolean; readonly hasRows: boolean; readonly onAll: () => void }) {
  const { i18n } = useLingui();
  if (!props.canManage || !props.hasRows) return null;
  return (
    <PageActionBar>
      <ActionBarItem itemId="spam-discard-all">
        <Button variant="destructive" data-testid={DISCARD_ALL_TEST_ID} onClick={props.onAll}>
          {i18n._('spam.action-discard-all')}
        </Button>
      </ActionBarItem>
    </PageActionBar>
  );
}

/** The link to the settings screen, beside the view tabs so both views and every width show it. */
function SettingsLink(): ReactNode {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  return (
    <Button
      variant="outline"
      onClick={() => void navigate({ to: storePathFor(SPAM_SETTINGS_PATH, ACTIVE_STORE_ALIAS) })}
    >
      {i18n._('spam.settings-link')}
    </Button>
  );
}

/** The two views' queries; only the shown one fetches its pages again on a filter change. */
function useHeldQueries(state: HeldListState) {
  const shown = useDeferredValue(state);
  return {
    list: useSpamPages<HeldOrderView>('/spam/held', heldFilterOf(shown), shown.view === 'list'),
    devices: useSpamPages<HeldDeviceView>('/spam/held/devices', devicesQueryOf(shown), shown.view === 'devices'),
    narrowed:
      shown.search.trim() !== '' || shown.deviceKey !== undefined || shown.storeId !== INITIAL_HELD_STATE.storeId,
  };
}

interface HeldViewsProps {
  readonly state: HeldListState;
  readonly change: (next: Partial<HeldListState>) => void;
  readonly canManage: boolean;
  readonly actions: ReturnType<typeof useHeldActions>;
  readonly queries: ReturnType<typeof useHeldQueries>;
}

/** The toolbar, then the List or By-device view. */
function HeldViews({ state, change, canManage, actions, queries }: HeldViewsProps): ReactNode {
  const stores = useStoreOptions();
  const shared = { canManage, busy: actions.busy, narrowed: queries.narrowed };
  return (
    <div className="grid gap-4">
      <HeldToolbar
        state={state}
        stores={stores.options}
        onChange={change}
        trailing={canManage ? <SettingsLink /> : null}
      />
      {state.view === 'list' ? (
        <HeldList
          {...shared}
          query={queries.list}
          storeNames={stores.options.length > 1 ? stores.names : null}
          onRelease={actions.release}
          onDiscard={actions.discard}
        />
      ) : (
        <DeviceList
          {...shared}
          query={queries.devices}
          onShowOrders={(deviceKey) => {
            change({ view: 'list', deviceKey, search: '' });
          }}
          onBlock={actions.setBlocking}
        />
      )}
    </div>
  );
}

/** The held submits of the caller's stores (the `orders.spam` leaf): List and By device, review actions (D4500). */
export function HeldOrdersPage(): ReactNode {
  const { i18n } = useLingui();
  const canManage = useHeldPermissions(useStoreScope(useActiveStore())).has(MANAGE_SPAM_KEY);
  const [state, setState] = useState<HeldListState>(INITIAL_HELD_STATE);
  const change = (next: Partial<HeldListState>): void => {
    setState((current) => ({ ...current, ...next }));
  };
  const queries = useHeldQueries(state);
  const actions = useHeldActions(state);
  return (
    <Page pageId={HELD_PAGE_ID}>
      <PageTitle>{i18n._('spam.page-title')}</PageTitle>
      <TitleActions
        canManage={canManage}
        hasRows={state.view === 'list' && rowsOf(queries.list).length > 0}
        onAll={() => {
          actions.setConfirmingAll(true);
        }}
      />
      <PageLayout>
        <FullWidthPageBlock blockId={HELD_BLOCK_ID}>
          <HeldViews state={state} change={change} canManage={canManage} actions={actions} queries={queries} />
        </FullWidthPageBlock>
      </PageLayout>
      <Confirmations actions={actions} />
    </Page>
  );
}

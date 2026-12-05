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
import { DeviceList, HeldList } from '../components/held-bodies';
import { HeldToolbar, type StoreOption } from '../components/held-toolbar';
import { HELD_BLOCK_ID, HELD_PAGE_ID, MANAGE_SPAM_KEY, SPAM_SETTINGS_PATH } from '../constants';
import { type HeldActions, useHeldActions } from '../hooks/use-held-actions';
import { heldCountMessageOf } from '../model/held-count';
import { devicesQueryOf, heldFilterOf, type HeldListState, INITIAL_HELD_STATE } from '../model/held-list-state';
import { NO_SELECTION } from '../model/held-selection';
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

const BLOCK_MESSAGE_IDS = {
  one: { title: 'spam.block-device-title', body: 'spam.block-device-body' },
  several: { title: 'spam.block-devices-title', body: 'spam.block-devices-body' },
} as const;

/** The confirmations of Discard all and of Discard and block device (one device or several). */
function Confirmations({ actions }: { readonly actions: HeldActions }): ReactNode {
  const ids = actions.blocking?.length === 1 ? BLOCK_MESSAGE_IDS.one : BLOCK_MESSAGE_IDS.several;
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
      <ConfirmDeleteDialog<readonly string[]>
        item={actions.blocking}
        nameOf={(deviceKeys) => String(deviceKeys.length)}
        messageIds={{ ...ids, cancel: 'spam.cancel', confirm: 'spam.action-block-device' }}
        pending={actions.busy}
        onConfirm={(deviceKeys) => void actions.blockDevices(deviceKeys)}
        onClose={() => {
          actions.setBlocking(null);
        }}
      />
    </>
  );
}

/** The link to the settings screen: the page's one action, in the title row at every width. */
function SettingsAction(): ReactNode {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  return (
    <PageActionBar>
      <ActionBarItem itemId="spam-settings">
        <Button
          variant="outline"
          onClick={() => void navigate({ to: storePathFor(SPAM_SETTINGS_PATH, ACTIVE_STORE_ALIAS) })}
        >
          {i18n._('spam.settings-link')}
        </Button>
      </ActionBarItem>
    </PageActionBar>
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
  readonly actions: HeldActions;
  readonly queries: ReturnType<typeof useHeldQueries>;
}

/** The toolbar, then the List or By-device view; the ticks live here so a filter change drops them. */
function HeldViews({ state, change, canManage, actions, queries }: HeldViewsProps): ReactNode {
  const stores = useStoreOptions();
  const summary = useSpamSummary();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(NO_SELECTION);
  const shared = { canManage, busy: actions.busy, narrowed: queries.narrowed };
  return (
    <div className="grid gap-4">
      <HeldToolbar
        state={state}
        stores={stores.options}
        onChange={(next) => {
          setTicked(NO_SELECTION);
          change(next);
        }}
      />
      {state.view === 'list' ? (
        <HeldList
          {...shared}
          query={queries.list}
          actions={actions}
          storeNames={stores.options.length > 1 ? stores.names : null}
          countOf={(shown, hasMore) => heldCountMessageOf(state, summary.data, shown, hasMore)}
          ticked={ticked}
          onTicked={setTicked}
        />
      ) : (
        <DeviceList
          {...shared}
          query={queries.devices}
          onShowOrders={(deviceKey) => {
            change({ view: 'list', deviceKey, search: '' });
          }}
          onBlock={(view) => {
            actions.setBlocking([view.deviceKey]);
          }}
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
      {canManage && <SettingsAction />}
      <PageLayout>
        <FullWidthPageBlock blockId={HELD_BLOCK_ID}>
          <HeldViews state={state} change={change} canManage={canManage} actions={actions} queries={queries} />
        </FullWidthPageBlock>
      </PageLayout>
      <Confirmations actions={actions} />
    </Page>
  );
}

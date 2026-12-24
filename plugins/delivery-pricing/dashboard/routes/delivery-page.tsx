import {
  CarriersTabSlot,
  storePathFor,
  type StoreScope,
  type SwitchableStoreView,
  useActiveStore,
  useHeldPermissions,
  useStoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  ActionBarItem,
  Button,
  FullWidthPageBlock,
  Page,
  PageActionBar,
  PageLayout,
  PageTitle,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { PricingList } from '../components/pricing-list';
import {
  ADD_PRICING_TEST_ID,
  CARRIERS_TAB_TEST_ID,
  CREATE_PRICING_KEY,
  DELIVERY_PAGE_ID,
  DELIVERY_PAGE_TEST_ID,
  DELIVERY_PATH,
  DELIVERY_TABS_TEST_ID,
  NEW_PRICING_PATH,
} from '../constants';
import { type DeliveryTab, deliveryTabsOf, shownTabOf, TAB_LABEL_IDS, tabSearchOf } from '../model/delivery-tabs';

const DELIVERY_BLOCK_ID = 'delivery-tabs';
const ADD_PRICING_ACTION_ID = 'delivery-pricing-add';

function TabBar({ tabs, tab }: { readonly tabs: readonly DeliveryTab[]; readonly tab: DeliveryTab }): ReactNode {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  return (
    <Tabs
      value={tab}
      onValueChange={(next) => {
        const chosen = tabs.find((candidate) => candidate === next);
        if (chosen !== undefined) void navigate({ to: DELIVERY_PATH, search: tabSearchOf(chosen) });
      }}
    >
      <TabsList data-testid={DELIVERY_TABS_TEST_ID} className="flex-wrap">
        {tabs.map((value) => (
          <TabsTrigger key={value} value={value}>
            {i18n._(TAB_LABEL_IDS[value])}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

interface StoreTabs {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly tabs: readonly DeliveryTab[];
  readonly tab: DeliveryTab | null;
}

/** The active store's tabs and the one shown, once the server says which keys the caller holds there. */
function useStoreTabs(store: SwitchableStoreView | undefined): StoreTabs {
  const scope = useStoreScope(store);
  const held = useHeldPermissions(scope);
  const search: { readonly tab?: unknown } = useSearch({ strict: false });
  const tabs = deliveryTabsOf(held);
  return { scope, held, tabs, tab: shownTabOf(search.tab, tabs) };
}

/**
 * Add option (a pricing option): in the title row on the pricing tab, for holders of the create key. The short label
 * keeps it beside "Delivery & shipping" on a phone, as on the other list pages.
 */
function AddPricingButton({ store }: { readonly store: SwitchableStoreView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button data-testid={ADD_PRICING_TEST_ID} render={<Link to={storePathFor(NEW_PRICING_PATH, store.id)} />}>
      {i18n._('delivery-pricing.add')}
    </Button>
  );
}

function DeliveryTabs({
  store,
  scope,
  held,
  tabs,
  tab,
}: StoreTabs & { readonly store: SwitchableStoreView }): ReactNode {
  const { i18n } = useLingui();
  if (tab === null) return <p>{i18n._('delivery-pricing.loading')}</p>;
  return (
    <div className="grid gap-4">
      <TabBar tabs={tabs} tab={tab} />
      {tab === 'pricing' ? (
        <PricingList store={store} scope={scope} held={held} />
      ) : (
        <div data-testid={CARRIERS_TAB_TEST_ID}>
          <CarriersTabSlot scope={scope} held={held} />
        </div>
      )}
    </div>
  );
}

/**
 * The `delivery` leaf (`/delivery`, captured "Delivery & Shipping"): the Carriers tab (P5.S1) and the Delivery pricing
 * tab (`?tab=pricing`) of the active store. The leaf opens with either key; each tab shows only to its own key's
 * holder, and the server checks every request again.
 */
export function DeliveryPage(): ReactNode {
  const { i18n } = useLingui();
  const store = useActiveStore();
  const storeTabs = useStoreTabs(store);
  const canAdd = store !== undefined && storeTabs.tab === 'pricing' && storeTabs.held.has(CREATE_PRICING_KEY);
  return (
    <Page pageId={DELIVERY_PAGE_ID}>
      <PageTitle>{i18n._('delivery-pricing.page-title')}</PageTitle>
      {canAdd && (
        <PageActionBar>
          <ActionBarItem itemId={ADD_PRICING_ACTION_ID}>
            <AddPricingButton store={store} />
          </ActionBarItem>
        </PageActionBar>
      )}
      <PageLayout>
        <FullWidthPageBlock blockId={DELIVERY_BLOCK_ID}>
          <div data-testid={DELIVERY_PAGE_TEST_ID} data-store-id={store?.id}>
            {store === undefined ? (
              <p>{i18n._('delivery-pricing.loading')}</p>
            ) : (
              <DeliveryTabs key={store.id} store={store} {...storeTabs} />
            )}
          </div>
        </FullWidthPageBlock>
      </PageLayout>
    </Page>
  );
}

import { LoadingRows, type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { TabsContent } from '@vendure/dashboard';
import type { ComponentType, ReactNode } from 'react';
import { PAGE_ELEMENT_ID, WALLETS_PAGE_TEST_ID } from '../constants';
import { useFinanceSearch } from '../hooks/use-finance-search';
import { accessOf, type FinanceTab, tabShown, tabsFor } from '../model/access';
import { CarrierTab } from './carrier-tab';
import { Quiet } from './list-states';
import { LostParcelsTab } from './lost-parcels-tab';
import { MoneyMap } from './money-map';
import { RefundsTab } from './refunds-tab';
import { TabBar } from './tab-bar';
import type { TabProps } from './tab-props';
import { WalletsTab } from './wallets-tab';

const TAB_LABEL_IDS: Readonly<Record<FinanceTab, string>> = {
  wallets: 'finance.tab-wallets',
  'carrier-cash': 'finance.tab-carrier-cash',
  'to-give-back': 'finance.tab-to-give-back',
  'lost-parcels': 'finance.tab-lost-parcels',
};

const SCREENS: Readonly<Record<FinanceTab, ComponentType<TabProps>>> = {
  wallets: WalletsTab,
  'carrier-cash': CarrierTab,
  'to-give-back': RefundsTab,
  'lost-parcels': LostParcelsTab,
};

function FinanceTabs(props: TabProps): ReactNode {
  const { i18n } = useLingui();
  const tabs = tabsFor(props.access);
  const shown = tabShown(tabs, props.search.tab);
  if (shown === undefined) return <Quiet id="finance.no-tab" />;
  const Screen = SCREENS[shown];
  return (
    <TabBar
      label={i18n._('finance.tabs')}
      tabs={tabs.map((value) => ({ value, label: i18n._(TAB_LABEL_IDS[value]) }))}
      shown={shown}
      onShow={(tab) => {
        props.change({ tab });
      }}
    >
      <TabsContent value={shown} className="grid grid-cols-1 gap-6">
        <Screen {...props} />
      </TabsContent>
    </TabBar>
  );
}

export function FinanceScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useFinanceSearch();
  const held = useHeldPermissions(scope);
  const access = accessOf(held);
  return (
    <div
      id={PAGE_ELEMENT_ID}
      tabIndex={-1}
      data-testid={WALLETS_PAGE_TEST_ID}
      className="@container grid grid-cols-1 gap-6 outline-none"
    >
      {access.seesMoneyMap && <MoneyMap scope={scope} />}
      {held.size === 0 ? (
        <LoadingRows labelId="finance.loading" />
      ) : (
        <FinanceTabs {...state} scope={scope} access={access} />
      )}
    </div>
  );
}

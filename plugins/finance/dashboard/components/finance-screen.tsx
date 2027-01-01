import { type StoreScope, TabBar, useHeldPermissionsAnswer } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { TabsContent } from '@vendure/dashboard';
import type { ComponentType, ReactNode } from 'react';
import { PAGE_ELEMENT_ID, WALLETS_PAGE_TEST_ID } from '../constants';
import { useFinanceSearch } from '../hooks/use-finance-search';
import { useOpensAtTabs } from '../hooks/use-opens-at-tabs';
import { accessOf, type FinanceTab, tabShown, tabsFor } from '../model/access';
import { CarrierTab } from './carrier-tab';
import { Loaded, Quiet } from './list-states';
import { LostParcelsTab } from './lost-parcels-tab';
import { MoneyMap } from './money-map';
import { RefundsTab } from './refunds-tab';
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
  const tabsRef = useOpensAtTabs(props.search);
  const tabs = tabsFor(props.access);
  const shown = tabShown(tabs, props.search.tab);
  if (shown === undefined) return <Quiet id="finance.no-tab" />;
  const Screen = SCREENS[shown];
  return (
    <div ref={tabsRef} className="scroll-mt-16">
      <TabBar
        label={i18n._('finance.tabs')}
        tabs={tabs.map((value) => ({ value, label: i18n._(TAB_LABEL_IDS[value]) }))}
        shown={shown}
        onShow={(tab) => {
          props.change({ tab, parcel: undefined });
        }}
      >
        <TabsContent value={shown} className="grid grid-cols-1 gap-6">
          <Screen {...props} />
        </TabsContent>
      </TabBar>
    </div>
  );
}

export function FinanceScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useFinanceSearch();
  const permissions = useHeldPermissionsAnswer(scope);
  return (
    <div
      id={PAGE_ELEMENT_ID}
      tabIndex={-1}
      data-testid={WALLETS_PAGE_TEST_ID}
      className="@container grid grid-cols-1 gap-6 outline-none"
    >
      <Loaded answer={permissions}>
        {(held) => {
          const access = accessOf(held);
          return (
            <>
              {access.seesMoneyMap && <MoneyMap scope={scope} />}
              <FinanceTabs {...state} scope={scope} access={access} />
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

import { LoadingRows, type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ComponentType, ReactNode } from 'react';
import { PAGE_ELEMENT_ID, WALLETS_PAGE_TEST_ID } from '../constants';
import { type SearchState, useFinanceSearch } from '../hooks/use-finance-search';
import { type Access, accessOf, FINANCE_TABS, type FinanceTab, tabShown, tabsFor } from '../model/access';
import { CarrierTab } from './carrier-tab';
import { Quiet } from './list-states';
import { MoneyMap } from './money-map';
import { RefundsTab } from './refunds-tab';
import { WalletsTab } from './wallets-tab';

export interface TabProps extends SearchState {
  readonly scope: StoreScope | null;
  readonly access: Access;
}

const TAB_LABEL_IDS: Readonly<Record<FinanceTab, string>> = {
  wallets: 'finance.tab-wallets',
  'carrier-cash': 'finance.tab-carrier-cash',
  'to-give-back': 'finance.tab-to-give-back',
  'lost-parcels': 'finance.tab-lost-parcels',
};

const SCREENS: Partial<Readonly<Record<FinanceTab, ComponentType<TabProps>>>> = {
  wallets: WalletsTab,
  'carrier-cash': CarrierTab,
  'to-give-back': RefundsTab,
};

function FinanceTabs(props: TabProps): ReactNode {
  const { i18n } = useLingui();
  const tabs = tabsFor(props.access).filter((tab) => SCREENS[tab] !== undefined);
  const shown = tabShown(tabs, props.search.tab);
  const Screen = shown === undefined ? undefined : SCREENS[shown];
  if (shown === undefined || Screen === undefined) return <Quiet id="finance.no-tab" />;
  return (
    <Tabs
      value={shown}
      className="grid grid-cols-1 gap-4"
      onValueChange={(next: string) => {
        props.change({ tab: FINANCE_TABS.find((tab) => tab === next) });
      }}
    >
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('finance.tabs')} className="h-auto! w-max">
          {tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="min-h-11">
              {i18n._(TAB_LABEL_IDS[tab])}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value={shown} className="grid grid-cols-1 gap-6">
        <Screen {...props} />
      </TabsContent>
    </Tabs>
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

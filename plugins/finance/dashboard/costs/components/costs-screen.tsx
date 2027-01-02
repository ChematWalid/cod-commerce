import {
  Quiet,
  type StoreScope,
  TabBar,
  useHeldPermissionsAnswer,
  useUrlState,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { TabsContent } from '@vendure/dashboard';
import type { ComponentType, ReactNode } from 'react';
import { Loaded } from '../../components/list-states';
import { tabShown } from '../../model/access';
import { costAccessOf, type CostsTab, costsTabsFor } from '../model/access';
import { allCostsOf, parseCostsSearch, withCostsChange } from '../model/costs-search';
import { AdSpendTab } from './ad-spend-tab';
import { CostsTabContent } from './costs-tab';
import { RatesTab } from './rates-tab';
import type { CostsTabProps } from './tab-props';

const TAB_LABEL_IDS: Readonly<Record<CostsTab, string>> = {
  costs: 'finance.tab-costs',
  'ad-spend': 'finance.tab-ad-spend',
  rates: 'finance.tab-rates',
};

const SCREENS: Readonly<Record<CostsTab, ComponentType<CostsTabProps>>> = {
  costs: CostsTabContent,
  'ad-spend': AdSpendTab,
  rates: RatesTab,
};

function CostsTabs(props: CostsTabProps): ReactNode {
  const { i18n } = useLingui();
  const tabs = costsTabsFor(props.access);
  const shown = tabShown(tabs, props.search.tab);
  if (shown === undefined) return <Quiet id="finance.no-tab" />;
  const Screen = SCREENS[shown];
  return (
    <TabBar
      label={i18n._('finance.costs-tabs')}
      tabs={tabs.map((value) => ({ value, label: i18n._(TAB_LABEL_IDS[value]) }))}
      shown={shown}
      onShow={(tab) => {
        props.change({ ...allCostsOf(props.search), tab, add: undefined });
      }}
    >
      <TabsContent value={shown} className="grid grid-cols-1 gap-6">
        <Screen {...props} />
      </TabsContent>
    </TabBar>
  );
}

export function CostsScreen({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const state = useUrlState(parseCostsSearch, withCostsChange);
  return (
    <Loaded answer={useHeldPermissionsAnswer(scope)}>
      {(held) => <CostsTabs {...state} scope={scope} access={costAccessOf(held)} />}
    </Loaded>
  );
}

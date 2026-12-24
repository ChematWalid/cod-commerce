import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, ORDER_LIST_TAB_IDS, type OrderListTab } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Tabs, TabsList, TabsTrigger, useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { OrderTabCountDto } from '../dto';
import { tabCountOf } from '../model/order-list-view';

const TAB_LABEL_IDS: Readonly<Record<OrderListTab, string>> = {
  all: 'order-ops.tab-all',
  'to-confirm': 'order-ops.tab-to-confirm',
  callbacks: 'order-ops.tab-callbacks',
  ready: 'order-ops.tab-ready',
};

const isOrderListTab = (value: string): value is OrderListTab =>
  (ORDER_LIST_TAB_IDS as readonly string[]).includes(value);

interface OrderTabsProps {
  readonly tab: OrderListTab;
  readonly counts: readonly OrderTabCountDto[] | undefined;
  readonly onChange: (tab: OrderListTab) => void;
}

/** A tab's count; a capped one is a floor ("1000+"). Nothing until the counts load. */
function TabCount({ tab, counts }: Pick<OrderTabsProps, 'counts'> & { readonly tab: OrderListTab }): ReactNode {
  const { i18n } = useLingui();
  const { formatNumber } = useLocalFormat();
  const found = tabCountOf(counts, tab);
  if (found === null) return null;
  const text = found.capped
    ? i18n._('order-ops.count-capped', { count: isolateLtr(`${formatNumber(found.count)}+`) })
    : formatNumber(found.count);
  return <LtrRun>{text}</LtrRun>;
}

/** The four views of the list, each with its count: the question an agent opens the page with (D4213). */
export function OrderTabs({ tab, counts, onChange }: OrderTabsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Tabs
      value={tab}
      onValueChange={(next: string) => {
        if (isOrderListTab(next)) onChange(next);
      }}
    >
      {/* One row that scrolls on a phone: its width would otherwise widen the whole list (issue 626). */}
      <div className="max-w-full overflow-x-auto">
        <TabsList aria-label={i18n._('order-ops.tabs-label')} className="w-max">
          {ORDER_LIST_TAB_IDS.map((id) => (
            <TabsTrigger key={id} value={id} className="gap-2">
              {i18n._(TAB_LABEL_IDS[id])}
              <TabCount tab={id} counts={counts} />
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

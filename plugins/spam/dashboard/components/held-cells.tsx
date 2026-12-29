import { LtrRun, PackContents } from '@cod/plugin-merchant-shell/shell-api';
import { type HeldOrderView, isolateLtr, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { itemCountOf } from '../model/held-view';
import { wilayaNameOf } from '../model/wilaya-names';

/** Who the buyer is: the name, the phone as served (masked unless the caller may see it) and, across stores, the store. */
export function Buyer({
  order,
  store,
}: {
  readonly order: HeldOrderView;
  readonly store: string | undefined;
}): ReactNode {
  return (
    <div className="grid gap-0.5">
      <bdi className="font-medium [overflow-wrap:anywhere]">{order.customer.name}</bdi>
      <span className="text-muted-foreground text-xs">
        <LtrRun>{order.customer.phone}</LtrRun>
      </span>
      {store !== undefined && <bdi className="text-muted-foreground text-xs">{store}</bdi>}
    </div>
  );
}

/** What the order would cost and how many pieces it holds: one fact, two lines. */
export function OrderCell({ order }: { readonly order: HeldOrderView }): ReactNode {
  const { i18n } = useLingui();
  const { formatNumber } = useLocalFormat();
  return (
    <div className="grid gap-0.5">
      <span className="font-medium tabular-nums">
        <LtrRun>{i18n._('spam.order-total', { total: formatNumber(order.total) })}</LtrRun>
      </span>
      <span className="text-muted-foreground text-xs">{i18n._('spam.order-items', { count: itemCountOf(order) })}</span>
    </div>
  );
}

export function HeldGoodsList({ order }: { readonly order: HeldOrderView }): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('spam.order-goods')} className="grid gap-1.5 text-sm">
      {order.items.map(({ label, quantity, contents }, index) => (
        <li key={index} className="[overflow-wrap:anywhere]">
          {i18n._('spam.order-line', {
            units: isolateLtr(quantity),
            product: isolateName(label ?? i18n._('spam.product-removed')),
          })}
          <PackContents contents={contents ?? []} packs={quantity} />
        </li>
      ))}
    </ul>
  );
}

/** Where and when: the wilaya by name (its code quiet beside it) and when it was held. */
export function WhereWhen({ order }: { readonly order: HeldOrderView }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const { provinceCode } = order.customer;
  return (
    <div className="grid gap-0.5 text-xs">
      <span>
        <bdi className="text-sm">{wilayaNameOf(provinceCode, i18n.locale)}</bdi>{' '}
        <span className="text-muted-foreground">
          <LtrRun>{provinceCode}</LtrRun>
        </span>
      </span>
      <time dateTime={order.createdAt} className="text-muted-foreground">
        {formatDate(order.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
      </time>
    </div>
  );
}

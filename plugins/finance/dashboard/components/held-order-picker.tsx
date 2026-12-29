import type { CarrierHeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Checkbox } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { HeldOrders } from '../hooks/use-held-orders';
import { useWords } from '../hooks/use-words';
import { Day, Money } from './atoms';
import { LoadError, ShowMore } from './list-states';

interface OrderTicksProps {
  readonly legendId: string;
  readonly hintId?: string;
  readonly held: HeldOrders;
  readonly orders: readonly CarrierHeldOrderView[];
  readonly isTicked: (order: CarrierHeldOrderView) => boolean;
  readonly onTick: (order: CarrierHeldOrderView, isTicked: boolean) => void;
}

function OrderTick({ order, isTicked, onTick }: Pick<OrderTicksProps, 'isTicked' | 'onTick'> & OrderProps): ReactNode {
  const { i18n } = useLingui();
  const { say } = useWords();
  return (
    <li>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox
          checked={isTicked(order)}
          onCheckedChange={(checked: boolean) => {
            onTick(order, checked);
          }}
        />
        <span className="flex flex-1 flex-wrap justify-between gap-x-3">
          <span>
            {say({ id: 'finance.order', values: { number: order.orderNumber ?? order.id } })} ·{' '}
            <Day at={order.endedAt} />
            {order.suggestLeaveOut && (
              <span className="cod-text-warning block text-xs">{i18n._('finance.order-disputed')}</span>
            )}
          </span>
          <Money amount={order.amount} />
        </span>
      </label>
    </li>
  );
}

interface OrderProps {
  readonly order: CarrierHeldOrderView;
}

export function OrderTicks({ legendId, hintId, held, orders, isTicked, onTick }: OrderTicksProps): ReactNode {
  const { i18n } = useLingui();
  const { pages } = held;
  return (
    <fieldset className="grid grid-cols-1 gap-2">
      <legend className="text-sm font-medium">{i18n._(legendId)}</legend>
      {hintId !== undefined && <p className="text-muted-foreground text-xs">{i18n._(hintId)}</p>}
      {pages.isError && pages.data === undefined && (
        <LoadError error={pages.error} onRetry={() => void pages.refetch()} />
      )}
      <ul className="max-h-64 overflow-y-auto">
        {orders.map((order) => (
          <OrderTick key={order.id} order={order} isTicked={isTicked} onTick={onTick} />
        ))}
      </ul>
      <ShowMore pages={pages} />
    </fieldset>
  );
}

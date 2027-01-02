import { isolateLtr, type StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { UNITS_IN_DOUBT_TEST_ID } from '../constants';
import { flagOf, type StockFlag } from '../model/stock-view';
import { ItemName, Money, Sku } from './atoms';

const FLAGS: Readonly<Record<StockFlag, { readonly labelId: string; readonly variant: 'destructive' | 'outline' }>> = {
  out: { labelId: 'inventory.flag-out', variant: 'destructive' },
  low: { labelId: 'inventory.flag-low', variant: 'outline' },
};

export function Flag({ item }: { readonly item: StockVariantView }): ReactNode {
  const { i18n } = useLingui();
  if (item.isRemoved) return <Badge variant="outline">{i18n._('inventory.flag-removed')}</Badge>;
  const flag = flagOf(item);
  if (flag === null) return null;
  return <Badge variant={FLAGS[flag].variant}>{i18n._(FLAGS[flag].labelId)}</Badge>;
}

function UnitsInDoubt({ item }: { readonly item: StockVariantView }): ReactNode {
  const { i18n } = useLingui();
  if (item.inDoubt === undefined) return null;
  return (
    <ul data-testid={UNITS_IN_DOUBT_TEST_ID} className="grid gap-1 text-sm">
      {item.inDoubt.map(({ units, orderNumber }) => (
        <li key={orderNumber}>
          {orderNumber === null
            ? i18n._('inventory.units-in-doubt', { count: units })
            : i18n._('inventory.units-in-doubt-of', { count: units, order: isolateLtr(orderNumber) })}
        </li>
      ))}
    </ul>
  );
}

export function VariantIdentity({ item }: { readonly item: StockVariantView }): ReactNode {
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{item.name}</ItemName>
      </span>
      <Sku sku={item.sku} />
      <Flag item={item} />
      <UnitsInDoubt item={item} />
    </div>
  );
}

export function BuyPrice({ item }: { readonly item: StockVariantView }): ReactNode {
  const { i18n } = useLingui();
  if (item.price === undefined) return null;
  if (item.price !== null) return <Money amount={item.price} />;
  return <span className="text-muted-foreground text-sm">{i18n._('inventory.no-price')}</span>;
}

export function LowLevel({ item }: { readonly item: StockVariantView }): ReactNode {
  const { i18n } = useLingui();
  if (item.lowQuantity == null) return null;
  return (
    <span className="text-muted-foreground text-xs">{i18n._('inventory.alert-at', { count: item.lowQuantity })}</span>
  );
}

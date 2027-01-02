import { LtrRun, TapButton, OrderLink } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, type MissingCarrierAccount, type MissingUnitsView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { daysSince, settleOfferOf } from '../model/missing-view';
import type { StoreReach } from '../model/stock-view';
import { ItemName, Money, Sku, StoreName } from './atoms';
import { SwitchStore } from './switch-store';

export interface MissingProps {
  readonly item: MissingUnitsView;
}

export interface MissingActions {
  readonly reach: StoreReach;
  readonly isBusy: boolean;
  readonly storeNameOf: (storeId: string) => string | null;
  readonly onSwitch: (storeId: string) => void;
  readonly onSettle: (item: MissingUnitsView) => void;
}

export function CarrierName({ account }: { readonly account: MissingCarrierAccount | null }): ReactNode {
  const { i18n } = useLingui();
  return account === null ? i18n._('inventory.no-carrier') : <ItemName>{account.name}</ItemName>;
}

export function MissingItem({ item, storeName }: MissingProps & { readonly storeName: string | null }): ReactNode {
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <ItemName>{item.name}</ItemName>
      </span>
      <Sku sku={item.sku} />
      <StoreName name={storeName} />
    </div>
  );
}

export function MissingSince({ item }: MissingProps): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  return (
    <div className="grid justify-items-start gap-1">
      <span>{i18n._('inventory.missing-days', { count: daysSince(item.since) })}</span>
      <time dateTime={item.since} className="text-muted-foreground text-xs">
        {formatDate(item.since, { dateStyle: 'medium' })}
      </time>
    </div>
  );
}

export function MissingDelivery({ item: { carrierAccount, order } }: MissingProps): ReactNode {
  return (
    <div className="grid justify-items-start gap-1">
      <CarrierName account={carrierAccount} />
      {order?.trackingNumber != null && (
        <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
          <LtrRun>{order.trackingNumber}</LtrRun>
        </span>
      )}
      <OrderLink order={order} />
    </div>
  );
}

export function MissingValue({ item: { value } }: MissingProps): ReactNode {
  const { i18n } = useLingui();
  if (value === undefined) return null;
  if (value !== null) return <Money amount={Number(value)} />;
  return <span className="text-muted-foreground text-sm">{i18n._('inventory.no-price')}</span>;
}

export function SettleAction({ item, actions }: MissingProps & { readonly actions: MissingActions }): ReactNode {
  const { i18n } = useLingui();
  const { reach, isBusy, storeNameOf, onSwitch, onSettle } = actions;
  const offer = settleOfferOf(item, reach);
  if (offer === null) return null;
  if (offer === 'switch') return <SwitchStore storeId={item.storeId} {...{ storeNameOf, onSwitch }} />;
  return (
    <TapButton
      variant="outline"
      disabled={isBusy}
      aria-label={i18n._('inventory.settle-of', { name: isolateName(item.name) })}
      onClick={() => {
        onSettle(item);
      }}
    >
      {i18n._('inventory.settle')}
    </TapButton>
  );
}

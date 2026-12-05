import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Label, NativeSelect, NativeSelectOption } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import type { OrderDetailDto } from '../dto';
import { formatDateTime } from '../model/format';
import { Fact } from './atoms';

/** The catalogue id of each order channel's name. */
const CHANNEL_IDS: Readonly<Record<string, string>> = {
  storefront: 'order-ops.detail-channel-storefront',
  dashboard: 'order-ops.detail-channel-dashboard',
  integration: 'order-ops.detail-channel-integration',
};

/**
 * The assignee control. It stays disabled and read-only until the team assignment exists (P4.S4): it shows who the
 * server says holds the order, or that nobody does.
 */
function AssigneeField({ assigned }: { readonly assigned: boolean }): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-muted-foreground text-xs font-normal">
        {i18n._('order-ops.detail-assignee')}
      </Label>
      <NativeSelect id={id} className="min-h-11 w-full" disabled value="current">
        <NativeSelectOption value="current">
          {i18n._(assigned ? 'order-ops.detail-assigned' : 'order-ops.detail-unassigned')}
        </NativeSelectOption>
      </NativeSelect>
    </div>
  );
}

/** Where the order came from, when it was placed, confirmed and scheduled, and who holds it. */
export function InfoCard({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  const channelId = Object.hasOwn(CHANNEL_IDS, order.source.channel) ? CHANNEL_IDS[order.source.channel] : undefined;
  return (
    <div className="grid gap-4">
      <dl className="grid gap-3">
        <Fact labelId="order-ops.detail-source">
          {channelId === undefined ? order.source.channel : i18n._(channelId)}
          {order.source.source !== '' && (
            <>
              {' · '}
              <bdi>{order.source.source}</bdi>
            </>
          )}
        </Fact>
        <Fact labelId="order-ops.detail-created">{formatDateTime(order.createdAt, i18n.locale)}</Fact>
        {order.confirmedAt !== null && (
          <Fact labelId="order-ops.detail-confirmed-at">{formatDateTime(order.confirmedAt, i18n.locale)}</Fact>
        )}
        {order.scheduledAt !== null && (
          <Fact labelId="order-ops.detail-scheduled-at">{formatDateTime(order.scheduledAt, i18n.locale)}</Fact>
        )}
        <Fact labelId="order-ops.detail-order-id">
          <LtrRun>{order.id}</LtrRun>
        </Fact>
      </dl>
      <AssigneeField assigned={order.assigneeId !== null} />
    </div>
  );
}

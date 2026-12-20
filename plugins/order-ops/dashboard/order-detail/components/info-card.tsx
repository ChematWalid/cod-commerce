import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { OrderDetailDto } from '../dto';
import { formatDateTime } from '../model/format';
import { Fact } from './atoms';

/** The catalogue id of each order channel's name. */
const CHANNEL_IDS: Readonly<Record<string, string>> = {
  storefront: 'order-ops.detail-channel-storefront',
  dashboard: 'order-ops.detail-channel-dashboard',
  integration: 'order-ops.detail-channel-integration',
};

/** Where the order came from, and when it was placed, confirmed and scheduled. */
export function InfoCard({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  const channelId = Object.hasOwn(CHANNEL_IDS, order.source.channel) ? CHANNEL_IDS[order.source.channel] : undefined;
  return (
    <dl className="grid gap-3">
      <Fact labelId="order-ops.detail-source">
        {channelId === undefined ? order.source.channel : i18n._(channelId)}
        {order.source.source !== '' && order.source.source !== order.source.channel && (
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
    </dl>
  );
}

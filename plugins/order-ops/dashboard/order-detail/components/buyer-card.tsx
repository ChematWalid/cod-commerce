import { AddressText, LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDER_BAN_TEST_ID, ORDER_BUYER_TEST_ID, ORDER_STANDING_TEST_ID } from '../constants';
import type { OrderDetailDto } from '../dto';
import {
  BAN_REASON_LABEL_IDS,
  canEditContact,
  communeNameOf,
  historyCountsOf,
  isMasked,
  showsBan,
  showsHistory,
  wilayaNameOf,
} from '../model/buyer';
import { useClientHistory } from '../queries';
import { Count, Fact } from './atoms';
import { CardError } from './states';

const DELIVERY_TYPE_IDS: Readonly<Record<string, string>> = {
  home: 'order-ops.detail-delivery-home',
  stopdesk: 'order-ops.detail-delivery-stopdesk',
};

/** "N orders · N delivered · N returned": each count set apart so Arabic text never reorders the numbers. */
function HistoryLine({
  scope,
  order,
}: {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
}): ReactNode {
  const { i18n } = useLingui();
  const history = useClientHistory(scope, order.id, showsHistory(order));
  if (!showsHistory(order)) return null;
  if (history.isError && history.data === undefined) {
    return (
      <CardError
        onRetry={() => {
          void history.refetch();
        }}
      />
    );
  }
  if (history.data === undefined) {
    return (
      <p role="status" aria-busy="true" className="text-muted-foreground text-sm">
        {i18n._('order-ops.loading')}
      </p>
    );
  }
  return (
    <ul aria-label={i18n._('order-ops.history-title')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {historyCountsOf(history.data).map((entry) => (
        <li key={entry.labelId}>
          <Count value={entry.count} /> {i18n._(entry.labelId)}
        </li>
      ))}
    </ul>
  );
}

interface BuyerCardProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly onEditContact: () => void;
  /** Opens the block dialog; the button shows only when the server's capability is on (issue 525). */
  readonly onBan?: () => void;
}

/** The commune by name, with its ONS code beside it for the dispatcher; the code alone when geo has no name. */
function CommuneLabel({ buyer }: { readonly buyer: OrderDetailDto['buyer'] }): ReactNode {
  const { i18n } = useLingui();
  const name = communeNameOf(buyer, i18n.locale);
  if (name === null) return <LtrRun>{buyer.communeOns}</LtrRun>;
  return (
    <>
      <bdi>{name}</bdi> (<LtrRun>{buyer.communeOns}</LtrRun>)
    </>
  );
}

/** The buyer's facts; the phone is a call link, or a note that it is hidden on a masked order. */
function BuyerFacts({ buyer }: { readonly buyer: OrderDetailDto['buyer'] }): ReactNode {
  const { i18n } = useLingui();
  return (
    <dl className="grid gap-3">
      <Fact labelId="order-ops.detail-buyer-name">
        <bdi className="font-medium">{buyer.name}</bdi>
      </Fact>
      <Fact labelId="order-ops.detail-buyer-phone">
        {buyer.phone === null ? (
          <span className="text-muted-foreground">{i18n._('order-ops.detail-phone-masked')}</span>
        ) : (
          <a
            className="inline-flex min-h-11 items-center underline-offset-2 hover:underline"
            href={`tel:${buyer.phone}`}
          >
            <LtrRun>{buyer.phone}</LtrRun>
          </a>
        )}
      </Fact>
      <Fact labelId="order-ops.detail-buyer-place">
        {wilayaNameOf(buyer.wilayaCode, i18n.locale)}
        {' · '}
        <CommuneLabel buyer={buyer} />
      </Fact>
      {buyer.address !== null && (
        <Fact labelId="order-ops.detail-buyer-address">
          <AddressText>{buyer.address}</AddressText>
        </Fact>
      )}
      <Fact labelId="order-ops.detail-buyer-delivery">
        {i18n._(DELIVERY_TYPE_IDS[buyer.deliveryType] ?? 'order-ops.status-unknown')}
      </Fact>
      {buyer.note !== null && (
        <Fact labelId="order-ops.detail-buyer-note">
          <bdi className="whitespace-pre-wrap">{buyer.note}</bdi>
        </Fact>
      )}
    </dl>
  );
}

/** "Banned: reason" when the buyer's number is banned in this business; the reason is left out when unknown. */
function StandingNote({ order }: { readonly order: OrderDetailDto }): ReactNode {
  const { i18n } = useLingui();
  const { standing } = order;
  if (standing === null || !standing.isBanned) return null;
  const reasonId = BAN_REASON_LABEL_IDS[standing.banReason ?? ''];
  return (
    <p role="status" data-testid={ORDER_STANDING_TEST_ID} className="text-destructive text-sm font-medium">
      {reasonId === undefined
        ? i18n._('order-ops.detail-standing-banned')
        : i18n._('order-ops.detail-standing-banned-reason', { reason: i18n._(reasonId) })}
    </p>
  );
}

/** Edit contact for those who may, and Ban when the server's capability is on. */
function BuyerActions({ order, scope, onEditContact, onBan }: BuyerCardProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap gap-2">
      {canEditContact(order) && (
        <Button type="button" variant="outline" className="min-h-11" disabled={scope === null} onClick={onEditContact}>
          {i18n._('order-ops.detail-contact-edit')}
        </Button>
      )}
      {showsBan(order) && (
        <Button
          type="button"
          variant="destructive"
          className="min-h-11"
          data-testid={ORDER_BAN_TEST_ID}
          disabled={onBan === undefined}
          onClick={onBan}
        >
          {i18n._('order-ops.detail-ban')}
        </Button>
      )}
    </div>
  );
}

/** Who bought: contact (the phone is absent on a masked order), place, delivery, note and their history by phone. */
export function BuyerCard(props: BuyerCardProps): ReactNode {
  const { i18n } = useLingui();
  const { order, scope } = props;
  return (
    <div className="grid gap-4" data-testid={ORDER_BUYER_TEST_ID}>
      <BuyerFacts buyer={order.buyer} />
      <StandingNote order={order} />
      <HistoryLine scope={scope} order={order} />
      {isMasked(order) && <p className="text-muted-foreground text-xs">{i18n._('order-ops.detail-masked-hint')}</p>}
      <BuyerActions {...props} />
    </div>
  );
}

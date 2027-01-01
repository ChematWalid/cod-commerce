import { OrderParcelNoticeSlot, ShipmentCardSlot, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { FullWidthPageBlock, PageBlock } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { ConfirmCheck } from '../../hooks/use-confirm-check';
import { AcceptanceCard } from '../components/acceptance-card';
import { AssignmentPanel } from '../components/assignment-panel';
import { BuyerCard } from '../components/buyer-card';
import { CommentsCard } from '../components/comments-card';
import { CustomFieldsCard } from '../components/custom-fields-card';
import { ExchangeCard } from '../components/exchange-card';
import { FoundParcelCard } from '../components/found-parcel-card';
import { InfoCard } from '../components/info-card';
import { ItemsCard } from '../components/items-card';
import { OrderHeader } from '../components/order-header';
import { TimelineCard } from '../components/timeline-card';
import { TotalsCard } from '../components/totals-card';
import { UpsellPanel } from '../components/upsell-panel';
import { ACCEPTANCE_CARD_TEXT_IDS, ORDER_DETAIL_BLOCK_IDS as BLOCKS } from '../constants';
import type { OrderDetailDto } from '../dto';
import type { OrderStoreState } from '../hooks/use-order-store';

type I18n = ReturnType<typeof useLingui>['i18n'];

/** What the blocks need: the order, where requests go, and what the header's buttons do. */
export interface OrderBlocksInput {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly storeState: OrderStoreState;
  readonly showFields: boolean;
  readonly busy: boolean;
  readonly confirmPending: boolean;
  readonly confirmCheck: ConfirmCheck;
  readonly onSelect: (action: string) => void;
  readonly onEditContact: () => void;
  readonly onBan: () => void;
  /** Whether the caller holds `orders.dispatch` on the order's store: without it nothing of dispatch is shown. */
  readonly canDispatch: boolean;
  readonly canSettleParcels: boolean;
  readonly onDispatch: () => void;
  readonly onCarrierChanged: () => void;
}

function parcelNoticeOf(input: OrderBlocksInput): ReactNode {
  const { order, scope, canDispatch, canSettleParcels, onDispatch, onCarrierChanged } = input;
  if (!canDispatch && !canSettleParcels) return null;
  const mayDispatch = order.allowedActions.includes('dispatch');
  return (
    <OrderParcelNoticeSlot
      scope={scope}
      orderId={order.id}
      onDispatch={mayDispatch ? onDispatch : null}
      onChanged={onCarrierChanged}
    />
  );
}

function HeaderBlock(input: OrderBlocksInput): ReactNode {
  const { i18n } = useLingui();
  const { order, storeState } = input;
  return (
    <>
      {storeState === 'unknown-store' && (
        <p role="alert" className="text-destructive mb-3 text-sm">
          {i18n._('order-ops.detail-store-unknown')}
        </p>
      )}
      <OrderHeader
        order={order}
        scope={input.scope}
        ready={storeState === 'ready'}
        busy={input.busy}
        confirmPending={input.confirmPending}
        confirmCheck={input.confirmCheck}
        onSelect={input.onSelect}
        onDispatch={input.onDispatch}
        notice={parcelNoticeOf(input)}
      />
    </>
  );
}

interface BlockSpec {
  readonly column: 'main' | 'side';
  readonly id: string;
  readonly titleId: string;
  readonly content: ReactNode;
}

const block = (i18n: I18n, { column, id, titleId, content }: BlockSpec): ReactNode => (
  <PageBlock key={id} column={column} blockId={id} title={i18n._(titleId)}>
    {content}
  </PageBlock>
);

function mainBlocks(i18n: I18n, input: OrderBlocksInput): ReactNode[] {
  const { order, scope, storeState } = input;
  const specs: BlockSpec[] = [
    {
      column: 'main',
      id: BLOCKS.items,
      titleId: 'order-ops.detail-items-title',
      content: <ItemsCard items={order.items} orderId={order.id} scope={scope} />,
    },
    {
      column: 'main',
      id: BLOCKS.upsell,
      titleId: 'order-ops.upsell-title',
      content: <UpsellPanel order={order} scope={scope} ready={storeState === 'ready'} />,
    },
    {
      column: 'main',
      id: BLOCKS.totals,
      titleId: 'order-ops.detail-totals-title',
      content: <TotalsCard order={order} scope={scope} ready={storeState === 'ready'} />,
    },
    {
      column: 'main',
      id: BLOCKS.timeline,
      titleId: 'order-ops.detail-timeline-title',
      content: <TimelineCard scope={scope} order={order} />,
    },
    {
      column: 'main',
      id: BLOCKS.comments,
      titleId: 'order-ops.detail-comments-title',
      content: <CommentsCard scope={scope} order={order} />,
    },
  ];
  const first = [...exchangeSpecs(order, scope), ...foundParcelSpecs(order), ...acceptanceSpecs(input)];
  return [...first, ...specs].map((spec) => block(i18n, spec));
}

/** First on an exchange's two orders, so the warning of a return that could not reopen is never below the fold. */
function exchangeSpecs(order: OrderDetailDto, scope: StoreScope | null): readonly BlockSpec[] {
  if (!order.exchange) return [];
  const content = <ExchangeCard order={order} scope={scope} />;
  return [{ column: 'main', id: BLOCKS.exchange, titleId: 'order-ops.exchange-card-title', content }];
}

function foundParcelSpecs({ foundParcel }: OrderDetailDto): readonly BlockSpec[] {
  if (!foundParcel) return [];
  const content = <FoundParcelCard foundParcel={foundParcel} />;
  return [{ column: 'main', id: BLOCKS.foundParcel, titleId: 'order-ops.found-parcel-title', content }];
}

function acceptanceSpecs({ order, storeState, onSelect }: OrderBlocksInput): readonly BlockSpec[] {
  const { acceptance } = order;
  if (!acceptance || acceptance.kind === 'kept-everything') return [];
  const isReady = storeState === 'ready';
  const content = <AcceptanceCard kind={acceptance.kind} order={order} ready={isReady} onSelect={onSelect} />;
  const titleId = ACCEPTANCE_CARD_TEXT_IDS[acceptance.kind].title;
  return [{ column: 'main', id: BLOCKS.acceptance, titleId, content }];
}

/** The shipment card of the carriers plugin, for those who may dispatch. */
function shipmentSpec({ order, scope, onCarrierChanged }: OrderBlocksInput): BlockSpec {
  return {
    column: 'side',
    id: BLOCKS.shipment,
    titleId: 'order-ops.detail-shipment-title',
    content: (
      <ShipmentCardSlot
        scope={scope}
        orderId={order.id}
        carrierAccountId={order.carrierAccountId}
        canChoose={order.allowedActions.includes('dispatch')}
        cancelled={order.status === 'canceled'}
        onChanged={onCarrierChanged}
      />
    ),
  };
}

function sideBlocks(i18n: I18n, input: OrderBlocksInput): ReactNode[] {
  const { order, scope, storeState, showFields, onEditContact, onBan } = input;
  const specs: BlockSpec[] = [
    {
      column: 'side',
      id: BLOCKS.buyer,
      titleId: 'order-ops.detail-buyer-title',
      content: <BuyerCard order={order} scope={scope} onEditContact={onEditContact} onBan={onBan} />,
    },
    { column: 'side', id: BLOCKS.info, titleId: 'order-ops.detail-info-title', content: <InfoCard order={order} /> },
    {
      column: 'side',
      id: BLOCKS.assignment,
      titleId: 'order-ops.assignment-title',
      content: <AssignmentPanel order={order} scope={scope} ready={storeState === 'ready'} />,
    },
  ];
  if (input.canDispatch) specs.push(shipmentSpec(input));
  if (showFields) {
    specs.push({
      column: 'side',
      id: BLOCKS.customFields,
      titleId: 'order-ops.detail-fields-title',
      content: <CustomFieldsCard order={order} scope={scope} />,
    });
  }
  return specs.map((spec) => block(i18n, spec));
}

/**
 * The page's blocks as real `PageBlock` elements (the layout sorts its direct children into columns, so a block
 * cannot hide inside a component). Store-bound cards wait for the order's store (`scope`).
 */
export function orderBlocks(i18n: I18n, input: OrderBlocksInput): ReactNode[] {
  return [
    <FullWidthPageBlock key={BLOCKS.header} blockId={BLOCKS.header}>
      <HeaderBlock {...input} />
    </FullWidthPageBlock>,
    ...mainBlocks(i18n, input),
    ...sideBlocks(i18n, input),
  ];
}

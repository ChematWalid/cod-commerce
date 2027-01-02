import type { OrderChannel, SentOrder, SentOrderItem } from '@cod/shared';
import type { NewCodOrder } from './cod-order-record';
import { searchTextOf } from './cod-order-record';
import type { IntakeScope } from './intake';
import type { BuiltOrder, OrderBuildRequest } from './order-build';
import { editItemOf } from './rows';

export interface OriginalOrder {
  readonly id: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly address: string | null;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly buyerNote: string | null;
  readonly assigneeId: string | null;
  readonly channel: OrderChannel;
  readonly source: string;
  readonly overweightFeeShown: number | null;
  readonly buyerOrdersBefore: number;
}

export interface FoundOrderSource {
  readonly scope: IntakeScope;
  readonly original: OriginalOrder;
  readonly sent: SentOrder;
  readonly carrierAccountId: string;
  readonly placedAt: Date;
}

export type NumberedSentItem = SentOrderItem & { readonly id: string };

type Destination = Pick<FoundOrderSource, 'original' | 'sent'>;

const isStillTheSamePlace = ({ original, sent }: Destination): boolean =>
  original.wilayaCode === sent.wilayaCode && original.communeOns === sent.communeOns;

const streetOf = (destination: Destination): string | null =>
  isStillTheSamePlace(destination) ? destination.original.address : null;

export const isStreetLeftOut = (destination: Destination): boolean =>
  destination.original.address !== null && streetOf(destination) === null;

const addressPartOf = (street: string | null): { readonly address?: string } =>
  street === null ? {} : { address: street };

export const buildRequestOf = ({ original, sent }: FoundOrderSource): OrderBuildRequest => ({
  customerId: original.customerId,
  recipient: {
    name: original.customerName,
    phoneE164: original.phoneE164,
    provinceCode: sent.wilayaCode,
    townOns: String(sent.communeOns),
    ...addressPartOf(streetOf({ original, sent })),
  },
  ...(original.buyerNote === null ? {} : { note: original.buyerNote }),
  shipping: sent.shipping,
  quoteDiscounts: sent.quoteDiscounts,
  total: sent.total,
  channel: original.channel,
});

const NOT_A_VISIT = {
  ...{ attribution: null, deviceId: null, pageMs: null, formMs: null, fbp: null, quoteHash: null },
  ...{ isSpam: false, riskLevel: null, riskReasons: null },
} as const;

const NO_OFFER_USED = { offerIds: [], appliedOffers: [] } as const;

export function foundOrderOf(
  { scope, original, sent, carrierAccountId, placedAt }: FoundOrderSource,
  items: readonly NumberedSentItem[],
  { orderId, productNames }: BuiltOrder,
  orderNumber: string,
): NewCodOrder {
  const address = streetOf({ original, sent });
  const { customerName, phoneE164, buyerNote, assigneeId, channel, source } = original;
  const { total, discountTotal, hasDiscount, shippingPriceSource, wilayaCode, communeOns, deliveryType } = sent;
  return {
    order: {
      ...scope,
      ...NOT_A_VISIT,
      ...NO_OFFER_USED,
      ...{ orderId, orderNumber, status: 'Pending', foundParcelOfOrderId: original.id, assigneeId, carrierAccountId },
      ...{ customerName, phoneE164, address, buyerNote, wilayaCode, communeOns, deliveryType, channel, source },
      ...{ total, discountTotal, hasDiscount, shippingPriceSource },
      signals: [],
      itemCount: items.reduce((sum, { quantity }) => sum + quantity, 0),
      overweightFeeShown: original.overweightFeeShown,
      buyerOrdersBefore: original.buyerOrdersBefore,
      trackingStatus: null,
      scheduledAt: null,
      ...{ createdAt: placedAt, lastStatusAt: placedAt, statusSince: placedAt },
      searchText: searchTextOf({ orderNumber, customerName, phoneE164, productNames }),
    },
    items: items.map((item) => ({ ...scope, ...editItemOf(item), id: item.id })),
  };
}

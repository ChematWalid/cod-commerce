import type { CodOrderState, OrderChannel, ShippingPriceSource } from '@cod/shared';
import { hasFixedLines } from '../domain/fixed-lines';
import {
  type CodOrderStoredItem,
  type RecordedContents,
  recordedContentsOf,
  storedItemOf,
} from '../domain/order-goods';
import type { AppliedOfferRecord } from '../domain/rows';
import type { CodOrderItemComponentEntity } from './cod-order-item-component.entity';
import type { CodOrderItemEntity } from './cod-order-item.entity';
import type { CodOrderEntity } from './cod-order.entity';

/** An order as an edit rebuilds it (D4310): its totals, offers, buyer, delivery and every line with its token facts. */
export interface CodOrderEditSource {
  readonly id: string;
  readonly orderId: string;
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly channel: OrderChannel;
  readonly total: number;
  readonly discountTotal: number;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly address: string | null;
  readonly deliveryType: string;
  readonly buyerNote: string | null;
  /** Null on a row an edit never touched: the engine's quote. */
  readonly shippingPriceSource: ShippingPriceSource | null;
  readonly appliedOffers: readonly AppliedOfferRecord[];
  readonly buyerOrdersBefore: number;
  /** Its goods reached the buyer or came back: only the note may still change (P5.S3). */
  readonly hasFixedLines: boolean;
  /** It gives goods of another order back (P5.S3). */
  readonly isExchange: boolean;
  readonly items: readonly CodOrderStoredItem[];
  readonly recordedContents: readonly RecordedContents[];
}

type ItemWithProducts = CodOrderItemEntity & { readonly components: readonly CodOrderItemComponentEntity[] };

export function editSourceOf(row: CodOrderEntity, items: readonly ItemWithProducts[]): CodOrderEditSource {
  const { orderId, status, channel, total, discountTotal, customerName, phoneE164, wilayaCode } = row;
  const { communeOns, address, deliveryType, buyerNote, shippingPriceSource, buyerOrdersBefore } = row;
  return {
    ...{ id: row.id, orderId, storeId: String(row.storeId), status, channel, total, discountTotal },
    ...{ customerName, phoneE164, wilayaCode, communeOns, address, deliveryType, buyerNote, shippingPriceSource },
    appliedOffers: [...row.appliedOffers],
    buyerOrdersBefore,
    hasFixedLines: hasFixedLines(row),
    isExchange: row.exchangeOfOrderId !== null,
    items: items.map(storedItemOf),
    recordedContents: recordedContentsOf(items),
  };
}

import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import {
  type GoodsLine,
  type GoodsOrder,
  type GoodsReturn,
  orderGoodsRows,
} from '../../../inventory/tests/fakes/order-goods-rows';

export const DELIVERY = 500;

export interface ViewLine extends GoodsLine {
  readonly product: number | null;
  readonly worth: number;
}

export interface ViewReturn extends GoodsReturn {
  readonly exchangedFor?: string;
}

export interface ViewOrder extends Omit<GoodsOrder, 'lines' | 'returns'> {
  readonly lines: readonly ViewLine[];
  readonly returns?: readonly ViewReturn[];
  readonly delivery?: number;
  readonly wilaya?: string;
  readonly adId?: string;
  readonly campaign?: string;
  readonly exchangeOf?: string;
  readonly foundFor?: string;
  readonly isSpam?: boolean;
  readonly placedAt?: string;
}

const PLACED_AT = '2026-12-05T10:00:00.000Z';
const sumOf = (amounts: readonly number[]): number => amounts.reduce((sum, amount) => sum + amount, 0);

const totalOf = ({ lines, delivery = DELIVERY }: ViewOrder): number =>
  delivery + sumOf(lines.map(({ worth }) => worth));
const acceptedTotalOf = ({ lines, delivery = DELIVERY }: ViewOrder): number | null =>
  lines.every(({ accepted }) => accepted === undefined)
    ? null
    : delivery + sumOf(lines.map(({ worth, quantity, accepted = quantity }) => (worth * accepted) / quantity));

const orderFactsOf = (order: ViewOrder): object => ({
  ...{ total: totalOf(order), acceptedTotal: acceptedTotalOf(order), discountTotal: 0, ...order.cash },
  ...{ exchangeOfOrderId: order.exchangeOf ?? null, foundParcelOfOrderId: order.foundFor ?? null },
  ...{ wilayaCode: order.wilaya ?? '16', isSpam: order.isSpam ?? false, createdAt: order.placedAt ?? PLACED_AT },
  attribution: order.adId === undefined ? null : { adId: order.adId, utmCampaign: order.campaign },
});

export function viewRows(orders: readonly ViewOrder[], businessId?: string): GivenRows {
  const rows = orderGoodsRows(orders, businessId);
  const lines = orders.flatMap((order) => order.lines);
  const packed = lines.filter(({ isPacked }) => isPacked === true);
  const returns = orders.flatMap((order) => order.returns ?? []);
  return {
    ...rows,
    cod_order: orders.map((order, index) => ({ ...rows['cod_order']?.[index], ...orderFactsOf(order) })),
    cod_order_item: lines.map(({ product, worth }, index) => ({
      ...{ ...rows['cod_order_item']?.[index], productId: product, totalPrice: worth },
    })),
    cod_order_item_component: packed.map(({ worth }, index) => ({
      ...{ ...rows['cod_order_item_component']?.[index], shareTotal: worth },
    })),
    return_record: returns.map(({ exchangedFor = null }, index) => ({
      ...{ ...rows['return_record']?.[index], exchangeOrderId: exchangedFor },
    })),
    return_record_line: (rows['goods_back'] ?? []).map((back) => ({
      ...{ businessId: back['businessId'], storeId: back['storeId'], returnId: back['returnId'] },
      ...{ variantId: back['variantId'], restockQty: back['restockedQty'], damagedQty: back['damagedQty'] },
      ...{ missingQty: Number(back['missingQty']) + Number(back['writtenOffQty']), isPaidFirst: false },
    })),
    inventory_movement: [],
  };
}

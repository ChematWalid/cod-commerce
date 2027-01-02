import type { ReturnKind, ReturnState } from '@cod/shared';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';

export const [BUSINESS, OTHER_BUSINESS, STORE] = ['1', '9', '2'];
export const ENDED_AT = '2026-12-10T10:00:00.000Z';
export const MARKED_AT = '2026-12-12T10:00:00.000Z';
export const PROCESSED_AT = '2026-12-20T10:00:00.000Z';
export const OTHER_STORE = '3';
export const [FROM, BEFORE] = ['2026-12-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z'];

export interface GoodsLine {
  readonly variantId: string;
  readonly quantity: number;
  readonly accepted?: number;
  readonly isPacked?: boolean;
}

export interface WentBack {
  readonly restocked?: number;
  readonly damaged?: number;
  readonly missing?: number;
  readonly writtenOff?: number;
}

export interface ReturnedLine {
  readonly line: number;
  readonly quantity: number;
  readonly refused?: number;
}

export interface GoodsReturn {
  readonly kind: ReturnKind;
  readonly state?: ReturnState;
  readonly processedAt?: string;
  readonly reversedAt?: string;
  readonly units: readonly ReturnedLine[];
  readonly went: Readonly<Record<string, WentBack>>;
}

export type GoodsEnd = 'delivered' | 'marked-delivered' | 'away' | 'returned' | 'lost';

export interface GoodsOrder {
  readonly lines: readonly GoodsLine[];
  readonly end: GoodsEnd;
  readonly costs: Readonly<Record<string, number | null>>;
  readonly isCancelled?: boolean;
  readonly hasNoFulfilment?: boolean;
  readonly hasNoGoodsOut?: boolean;
  readonly hasNoMoves?: boolean;
  readonly outQty?: number;
  readonly storeId?: string;
  readonly endedAt?: string;
  readonly cash?: Readonly<Partial<Record<'total' | 'exchangeCredit' | 'returnedCash', number>>>;
  readonly filledAt?: string;
  readonly returns?: readonly GoodsReturn[];
}

const ENDS: Readonly<Record<GoodsEnd, (at: string) => object>> = {
  delivered: (deliveredAt) => ({ status: 'Delivered', deliveredAt }),
  'marked-delivered': () => ({ status: 'Delivered' }),
  away: () => ({ status: 'Shipped' }),
  returned: (returnedAt) => ({ status: 'Returned', returnedAt }),
  lost: (lostAt) => ({ status: 'Returned', lostAt, endId: '77' }),
};

const PACK_VARIANT = '99';
const itemIdOf = (orderId: string, line: number): string => `${orderId}0${String(line)}`;
const packedIdOf = (itemId: string): string => `${itemId}7`;
export const lineOfItem = (itemId: string): number => Number(itemId.slice(-1));

const variantsIn = ({ lines }: GoodsOrder): string[] => [...new Set(lines.map(({ variantId }) => variantId))];
const unitsOf = ({ lines }: GoodsOrder, variantId: string): number =>
  lines.reduce((sum, line) => (line.variantId === variantId ? sum + line.quantity : sum), 0);

interface Numbered {
  readonly order: GoodsOrder;
  readonly id: string;
  readonly scope: { readonly businessId: string; readonly storeId: string };
}

const itemsOf = ({ order, id, scope }: Numbered) =>
  order.lines.map(({ variantId, quantity, accepted, isPacked = false }, index) => ({
    ...{ ...scope, id: itemIdOf(id, index + 1), codOrderId: id, productId: 3, totalPrice: 1_000 },
    ...(isPacked
      ? { variantId: PACK_VARIANT, quantity: 1 }
      : { variantId, quantity, acceptedQuantity: accepted ?? null }),
  }));

const packedOf = ({ order, id, scope }: Numbered) =>
  order.lines.flatMap(({ variantId, quantity, accepted, isPacked = false }, index) => {
    const itemId = itemIdOf(id, index + 1);
    const units = { variantId, quantity, acceptedQuantity: accepted ?? null, productId: 4, shareTotal: 1_000 };
    return isPacked ? [{ ...scope, id: packedIdOf(itemId), itemId, ...units }] : [];
  });

const movesOf = ({ order, id: codOrderId, scope }: Numbered) =>
  order.lines.flatMap(({ variantId, quantity }, index) => {
    if (order.hasNoMoves === true) return [];
    const [fulfilmentId, unitCost] = [codOrderId, order.costs[variantId] ?? null];
    const move = { ...scope, codOrderId, variantId, fulfilmentId, unitCost, isCounted: true };
    const sale = { ...move, movementId: `${codOrderId}1${String(index)}`, units: quantity };
    const filled = { ...sale, costFilledAt: order.filledAt ?? null };
    const isCancelled = order.isCancelled === true;
    return isCancelled
      ? [filled, { ...move, movementId: `${codOrderId}2${String(index)}`, units: -quantity }]
      : [filled];
  });

const outOf = ({ order, id: codOrderId, scope }: Numbered) =>
  order.hasNoGoodsOut === true
    ? []
    : variantsIn(order).map((variantId) => ({
        ...{ ...scope, codOrderId, variantId, isCounted: true, unitCost: order.costs[variantId] ?? null },
        outQty: order.outQty ?? (order.isCancelled === true ? 0 : unitsOf(order, variantId)),
      }));

export const returnIdOf = (orderId: string, index = 0): string => `${orderId}5${String(index + 1)}`;
const returnsOf = ({ order, id: codOrderId, scope }: Numbered) =>
  (order.returns ?? []).map((came, index) => ({
    came,
    row: { ...scope, returnId: returnIdOf(codOrderId, index) },
    codOrderId,
    order,
  }));
type NumberedReturn = ReturnType<typeof returnsOf>[number];

const recordOf = ({ came, row: { returnId: id, ...scope }, codOrderId }: NumberedReturn) => {
  const { kind, state = 'processed', processedAt = PROCESSED_AT } = came;
  const isProcessed = state === 'processed' || state === 'reversed';
  return { ...scope, id, codOrderId, kind, state, processedAt: isProcessed ? processedAt : null };
};
const expectedOf = ({ came, row, codOrderId, order }: NumberedReturn) =>
  came.units.map(({ line, quantity, refused = 0 }) => {
    const itemId = itemIdOf(codOrderId, line);
    const { variantId, isPacked = false } = order.lines[line - 1] ?? { variantId: PACK_VARIANT };
    const componentId = isPacked ? packedIdOf(itemId) : null;
    return { ...row, itemId, componentId, variantId, quantity, refusedQuantity: refused };
  });
const backOf = ({ came, row, codOrderId }: NumberedReturn) =>
  Object.entries(came.went).map(([variantId, { restocked = 0, damaged = 0, missing = 0, writtenOff = 0 }]) => ({
    ...{ ...row, codOrderId, variantId, restockedQty: restocked, damagedQty: damaged, missingQty: missing },
    ...{ writtenOffQty: writtenOff, reversedAt: came.reversedAt ?? null },
  }));

export function orderGoodsRows(orders: readonly GoodsOrder[], businessId: string = BUSINESS): GivenRows {
  const numbered = orders.map((order, index): Numbered => {
    const scope = { businessId, storeId: order.storeId ?? STORE };
    return { order, id: String(index + 1), scope };
  });
  const returns = numbered.flatMap(returnsOf);
  return {
    cod_order: numbered.map(({ order, id, scope }) => ({
      ...{ ...scope, ...ENDS[order.end](order.endedAt ?? ENDED_AT), id, statusSince: MARKED_AT, ...order.cash },
      ...(order.isCancelled === true ? { status: 'Cancelled' } : {}),
    })),
    cod_order_item: numbered.flatMap(itemsOf),
    cod_order_item_component: numbered.flatMap(packedOf),
    parcel: numbered.map(({ order, id, scope }) => ({
      ...{ ...scope, id, codOrderId: id, state: 'dispatched' },
      fulfilmentId: order.hasNoFulfilment === true ? null : id,
    })),
    fulfillment: numbered.map(({ order, id }) => ({
      id,
      state: order.isCancelled === true ? 'Cancelled' : 'Delivered',
    })),
    goods_move: numbered.flatMap(movesOf),
    goods_out: numbered.flatMap(outOf),
    return_record: returns.map(recordOf),
    return_record_item: returns.flatMap(expectedOf),
    goods_back: returns.flatMap(backOf),
  };
}

export const together = (ours: GivenRows, theirs: GivenRows): GivenRows =>
  Object.fromEntries(Object.entries(ours).map(([table, rows]) => [table, [...rows, ...(theirs[table] ?? [])]]));

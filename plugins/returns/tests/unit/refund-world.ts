import { ReturnRefunds } from '../../application/return-refunds';
import type { ReturnedOrder } from '../../domain/ports/returned-orders.port';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import type { ArrivedLine } from '../../domain/units';
import { caseDay, type CaseOrder, type CaseReturn, type Goods, type RefundStep } from '../fakes/refund-cases';
import { anOrder } from './corrected-returns-world';

const idsOf = (keys: readonly string[], from: number): ReadonlyMap<string, string> =>
  new Map(keys.map((key, index) => [key, String(from + index)]));
const idIn = (ids: ReadonlyMap<string, string>, key: string): string => {
  const id = ids.get(key);
  if (id === undefined) throw new Error(`the case names no ${key}`);
  return id;
};
const variantOf = (unit: string): string => `v${unit}`;
const amount = (goods: Goods | undefined, unit: string): number => goods?.[unit] ?? 0;

const ENDS = {
  delivered: { status: 'Delivered', deliveredAt: caseDay(9) },
  away: { status: 'Shipped' },
  lost: { status: 'Returned', lostAt: caseDay(9) },
  returned: { status: 'Returned', returnedAt: caseDay(9) },
  cancelled: { status: 'Cancelled', dispatchedAt: null },
} as const satisfies Record<CaseOrder['end'], Partial<ReturnedOrder>>;

function orderOf(orderIds: ReadonlyMap<string, string>, key: string, sold: CaseOrder): ReturnedOrder {
  const id = idIn(orderIds, key);
  const goods = Object.values(sold.units).reduce((sum, { total }) => sum + total, 0);
  return anOrder(id, {
    ...{ total: goods - (sold.discount ?? 0) + sold.delivery, shippingPrice: sold.delivery },
    ...{ exchangeCredit: sold.credit ?? null, acceptedTotal: sold.acceptedTotal ?? null },
    exchangeOfOrderId: sold.exchangeOf === undefined ? null : idIn(orderIds, sold.exchangeOf),
    createdAt: caseDay(sold.placedOn),
    ...ENDS[sold.end],
    items: Object.entries(sold.units).map(([unit, { quantity, total, pack }]) => ({
      ...{
        id: `${id}${unit}`,
        itemId: `${id}${pack ?? unit}`,
        componentId: pack === undefined ? null : `${id}${unit}`,
      },
      ...{ productId: '3', variantId: variantOf(unit), quantity, total, label: null, pack: null },
      acceptedQuantity: sold.accepted?.[unit] ?? null,
    })),
  });
}

function recordOf(
  { id, orderIds, orders }: { id: string; orderIds: ReadonlyMap<string, string>; orders: RefundStep['orders'] },
  came: CaseReturn,
): ReturnRecord {
  const codOrderId = idIn(orderIds, came.of);
  return {
    ...{ id, codOrderId, storeId: '2', kind: came.kind, state: came.state, parcelId: null },
    exchangeOrderId: came.exchange === undefined ? null : idIn(orderIds, came.exchange),
    ...{ openedAt: null, openedById: null, conflictAt: null },
    processedAt: came.processedOn === undefined || came.state === 'open' ? null : caseDay(came.processedOn),
    items: Object.entries(came.units).map(([unit, quantity]) => {
      const pack = orders[came.of]?.units[unit]?.pack;
      return {
        ...{ itemId: `${codOrderId}${pack ?? unit}`, componentId: pack === undefined ? null : `${codOrderId}${unit}` },
        ...{ productId: '3', variantId: variantOf(unit), quantity, refusedQuantity: amount(came.refused, unit) },
      };
    }),
  };
}

const linesOf = ({ units, damaged, missing }: CaseReturn): readonly ArrivedLine[] =>
  Object.entries(units).map(([unit, quantity]) => {
    const [damagedQty, missingQty] = [amount(damaged, unit), amount(missing, unit)];
    return {
      ...{ productId: '3', variantId: variantOf(unit), damagedQty, missingQty, isPaidFirst: false },
      restockQty: quantity - damagedQty - missingQty,
    };
  });

export function refundWorld({ orders, returns }: RefundStep) {
  const orderIds = idsOf(Object.keys(orders), 10);
  const returnIds = idsOf(Object.keys(returns), 50);
  const rows = Object.entries(orders).map(([key, sold]) => orderOf(orderIds, key, sold));
  const records = Object.entries(returns).map(([key, came]) =>
    recordOf({ id: idIn(returnIds, key), orderIds, orders }, came),
  );
  const refunds = new ReturnRefunds(
    { find: (_scope, _stores, id) => Promise.resolve(rows.find((row) => row.id === id) ?? null) },
    {
      ofOrder: (_scope, id) => Promise.resolve(records.filter(({ codOrderId }) => codOrderId === id)),
      ofExchange: (_scope, id) => Promise.resolve(records.filter(({ exchangeOrderId }) => exchangeOrderId === id)),
      linesOf: (_scope, id) =>
        Promise.resolve(
          Object.entries(returns).flatMap(([key, came]) => (idIn(returnIds, key) === id ? linesOf(came) : [])),
        ),
    },
    {
      foundOf: (_scope, { returnId }) =>
        Promise.resolve(
          new Map(
            Object.entries(returns).flatMap(([key, { found = {} }]) =>
              idIn(returnIds, key) === returnId
                ? Object.entries(found).map(([unit, quantity]) => [variantOf(unit), quantity] as const)
                : [],
            ),
          ),
        ),
    },
  );
  const keyOf = (ids: ReadonlyMap<string, string>, id: string): string =>
    [...ids].find(([, value]) => value === id)?.[0] ?? id;
  return {
    refunds,
    rows,
    returnKeyOf: (id: string) => keyOf(returnIds, id),
    orderKeyOf: (id: string) => keyOf(orderIds, id),
  };
}

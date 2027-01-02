import { type CollectedCashFacts, collectedCashOf, collectedCashSql, reachedBuyer, reachedBuyerSql } from './cash';

/** One unit of an order that is priced on its own: a line, or a product of a pack. `total` is after line offers. */
export interface PaidItem {
  readonly id: string;
  readonly variantId: string;
  readonly quantity: number;
  readonly acceptedQuantity: number | null;
  readonly total: number;
}

/** Units of one {@link PaidItem}. */
export interface PaidUnits {
  readonly id: string;
  readonly quantity: number;
}

/** The units of an order that came back earlier, and what was given for them. */
export interface GivenBefore {
  readonly units: readonly PaidUnits[];
  readonly amount: number;
}

/** Nothing came back before. */
export const NOTHING_GIVEN: GivenBefore = { units: [], amount: 0 };

/** The two parts of a payment, whole DZD. */
export interface PaidSplit<Amount = number> {
  readonly goods: Amount;
  readonly delivery: Amount;
}

/** How a payment splits: a short one comes off the delivery first (D6345). */
export function paidSplitOf(paid: number, delivery: number, keptGoods: number): PaidSplit {
  const goods = Math.max(paid - delivery, Math.min(paid, keptGoods));
  return { goods, delivery: paid - goods };
}

const deliveryPriceSql = (alias: string): string =>
  `(${alias}."total" + ${alias}."discountTotal" - (
      SELECT COALESCE(SUM(priced."totalPrice"), 0) FROM "cod_order_item" priced
      WHERE priced."businessId" = ${alias}."businessId" AND priced."storeId" = ${alias}."storeId"
        AND priced."codOrderId" = ${alias}."id"))`;

/** SQL twin of {@link paidSplitOf} on the cash of `alias`, a `cod_order` row; `keptGoodsSql` is never null. */
export function paidSplitSql(alias: string, keptGoodsSql: string): PaidSplit<string> {
  const cash = `(${collectedCashSql(alias)})`;
  const keptGoods = `CASE WHEN ${alias}."exchangeCredit" IS NULL THEN ${keptGoodsSql} ELSE 0 END`;
  const goods = `CASE WHEN ${reachedBuyerSql(alias)}
    THEN GREATEST(${cash} - ${deliveryPriceSql(alias)}, LEAST(${cash}, ${keptGoods})) ELSE 0 END`;
  return { goods, delivery: `(${cash} - ${goods})` };
}

/** What the credit an exchange used adds to {@link paidSplitSql}: with its cash, the goods part is {@link goodsPaidOf}; for an exchange that reached its buyer and whose credit was paid. */
export function creditSplitSql(alias: string): PaidSplit<string> {
  const used = `LEAST(${alias}."exchangeCredit", COALESCE(${alias}."acceptedTotal", ${alias}."total"))`;
  const paid = `(${collectedCashSql(alias)}) + ${used}`;
  const goods = `(GREATEST(${paid} - ${deliveryPriceSql(alias)}, 0) - ${paidSplitSql(alias, '0').goods})`;
  return { goods, delivery: `(${used} - ${goods})` };
}

/** What the buyer paid for the goods, in cash and, on an exchange, in credit; 0 for goods that never reached them. */
export function goodsPaidOf(
  order: CollectedCashFacts & {
    readonly shippingPrice: number;
    readonly keptGoods: number;
    readonly isCreditPaid: boolean;
  },
): number {
  if (!reachedBuyer(order)) return 0;
  const { exchangeCredit, acceptedTotal, total, shippingPrice, keptGoods, isCreditPaid } = order;
  const cash = collectedCashOf(order);
  if (exchangeCredit === null) return paidSplitOf(cash, shippingPrice, keptGoods).goods;
  const credit = isCreditPaid ? Math.min(exchangeCredit, acceptedTotal ?? total) : 0;
  return paidSplitOf(cash + credit, shippingPrice, 0).goods;
}

const NO_WORTH = BigInt(0);

const acceptedOf = ({ acceptedQuantity, quantity }: PaidItem): number => acceptedQuantity ?? quantity;

const worthOf = (items: readonly PaidItem[], unitsOf: (item: PaidItem) => number): bigint =>
  items.reduce((sum, item) => sum + (BigInt(item.total) * BigInt(unitsOf(item))) / BigInt(item.quantity), NO_WORTH);

const worthOfUnits = (items: readonly PaidItem[], units: readonly PaidUnits[]): bigint =>
  worthOf(items, (item) => {
    const back = units.filter(({ id }) => id === item.id).reduce((sum, { quantity }) => sum + quantity, 0);
    return Math.min(back, acceptedOf(item));
  });

/** What the buyer paid for `units`, by worth and less what was given `before`: all together exactly `goodsPaid` (D6344). */
export function goodsShareOf(
  goodsPaid: number,
  items: readonly PaidItem[],
  units: readonly PaidUnits[],
  before: GivenBefore,
): number {
  const worthBefore = worthOfUnits(items, before.units);
  const worthBack = worthOfUnits(items, [...before.units, ...units]);
  if (worthBack === worthBefore) return 0;
  const shared = (BigInt(goodsPaid) * worthBack) / worthOf(items, acceptedOf);
  return Math.max(0, Number(shared) - before.amount);
}

/** What the accepted units and the delivery come to, whole DZD: the whole total when nothing was refused. */
export function acceptedTotalOf(
  { total, shippingPrice }: { readonly total: number; readonly shippingPrice: number },
  items: readonly PaidItem[],
): number {
  const ordered = items.map((item) => ({ ...item, acceptedQuantity: null }));
  const accepted = items.map((item) => ({ id: item.id, quantity: acceptedOf(item) }));
  return shippingPrice + goodsShareOf(total - shippingPrice, ordered, accepted, NOTHING_GIVEN);
}

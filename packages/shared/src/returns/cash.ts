import type { GoodsFacts } from '../orders/goods-place';

/** The facts of an order that say what cash was really collected on it, whole DZD. */
export interface CollectedCashFacts extends GoodsFacts {
  readonly total: number;
  readonly exchangeCredit: number | null;
  readonly acceptedTotal: number | null;
  readonly returnedCash: number | null;
}

/** Whether the buyer got the order's goods, also when they came back later. */
export const reachedBuyer = ({ status, deliveredAt, returnedAt, lostAt }: GoodsFacts): boolean =>
  deliveredAt !== null || (status === 'Delivered' && returnedAt === null && lostAt === null);

/** The cash really collected on an order, whole DZD (D6301). */
export function collectedCashOf(order: CollectedCashFacts): number {
  const { total, exchangeCredit, acceptedTotal, returnedCash, returnedAt, lostAt } = order;
  if (reachedBuyer(order)) return Math.max(0, (acceptedTotal ?? total) - (exchangeCredit ?? 0));
  return returnedAt !== null && lostAt === null ? (returnedCash ?? 0) : 0;
}

/** SQL twin of {@link reachedBuyer} over `alias`, a `cod_order` row. */
export const reachedBuyerSql = (alias: string): string =>
  `(${alias}."deliveredAt" IS NOT NULL
    OR (${alias}."status" = 'Delivered' AND ${alias}."returnedAt" IS NULL AND ${alias}."lostAt" IS NULL))`;

/** SQL twin of {@link collectedCashOf} over `alias`, a `cod_order` row. */
export const collectedCashSql = (alias: string): string =>
  `CASE WHEN ${reachedBuyerSql(alias)}
      THEN GREATEST(COALESCE(${alias}."acceptedTotal", ${alias}."total") - COALESCE(${alias}."exchangeCredit", 0), 0)
    WHEN ${alias}."returnedAt" IS NOT NULL AND ${alias}."lostAt" IS NULL
      THEN COALESCE(${alias}."returnedCash", 0)
    ELSE 0 END`;

/** SQL for when the cash of `alias`, a `cod_order` row, was collected; meaningful only where that cash is above 0. */
export const collectedAtSql = (alias: string): string =>
  `COALESCE(${alias}."deliveredAt", ${alias}."returnedAt", ${alias}."statusSince")`;

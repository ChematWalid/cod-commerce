import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import type { ProfitParameters } from '@cod/shared';

export interface ReturnedUnitsParameters extends Pick<ProfitParameters, 'business'> {
  /** A query of the missing units of each return and variant that never turned up: `storeId`, `returnId`, `variantId`, `units`. */
  readonly neverFound: string;
  /** The SQL of the id of the one return to read; every return of the business without it. */
  readonly onlyReturn?: string;
}

const PRICE_DIGITS = 1_000_000_000;
const OF_VARIANT = 'PARTITION BY expected."returnId", expected."variantId"';
const DEARER_FIRST = `${OF_VARIANT} ORDER BY expected."unitPrice" DESC, expected."unitId" ROWS UNBOUNDED PRECEDING`;

const expectedSql = ({ business, neverFound, onlyReturn = 'returned.id' }: ReturnedUnitsParameters): string => `
    SELECT returned."storeId", returned."codOrderId", returned.id AS "returnId", returned."exchangeOrderId",
      returned.kind, item."itemId", item."componentId", item."variantId", item.quantity,
      item."refusedQuantity" AS refused, item.quantity - item."refusedQuantity" AS paid,
      COALESCE(item."componentId", item."itemId") AS "unitId",
      unit."orderedWorth" * ${String(PRICE_DIGITS)} / unit."orderedUnits" AS "unitPrice",
      COALESCE(line."isPaidFirst", FALSE) AS "isPaidFirst",
      COALESCE(line."restockQty" + line."damagedQty" + line."missingQty" - COALESCE(gone.units, line."missingQty"), 0)
        AS came
    FROM return_record returned
    JOIN return_record_item item ON item."businessId" = returned."businessId" AND item."storeId" = returned."storeId"
      AND item."returnId" = returned.id
    JOIN (${orderUnitsWorthSql({ business })}) unit ON unit."storeId" = returned."storeId"
      AND unit."codOrderId" = returned."codOrderId" AND unit."itemId" = item."itemId"
      AND unit."componentId" IS NOT DISTINCT FROM item."componentId"
    LEFT JOIN return_record_line line ON line."businessId" = returned."businessId"
      AND line."storeId" = returned."storeId" AND line."returnId" = returned.id AND line."variantId" = item."variantId"
    LEFT JOIN (${neverFound}) gone ON gone."storeId" = returned."storeId" AND gone."returnId" = returned.id
      AND gone."variantId" = item."variantId"
    WHERE returned."businessId" = ${business} AND returned.id = ${onlyReturn}`;

/** The units of every return of a business, whatever its state, and how many of each arrived: the dearer ones first, the refused ones before the paid ones unless staff said otherwise (D6323). */
export const returnedUnitsSql = (parameters: ReturnedUnitsParameters): string => `
  SELECT shared."storeId", shared."codOrderId", shared."returnId", shared."exchangeOrderId", shared.kind,
    shared."itemId", shared."componentId", shared.quantity, (shared.paid + shared.refused)::int AS arrived,
    shared.refused::int AS refused
  FROM (
    SELECT counted.*,
      LEAST(GREATEST(counted.came - CASE WHEN counted."isPaidFirst" THEN counted."allPaid" ELSE 0 END
        - counted."refusedBefore", 0), counted."refusedUnits") AS refused,
      LEAST(GREATEST(counted.came - CASE WHEN counted."isPaidFirst" THEN 0 ELSE counted."allRefused" END
        - counted."paidBefore", 0), counted."paidUnits") AS paid
    FROM (
      SELECT expected."storeId", expected."codOrderId", expected."returnId", expected."exchangeOrderId", expected.kind,
        expected."itemId", expected."componentId", expected.quantity, expected.came, expected."isPaidFirst",
        expected.refused AS "refusedUnits", expected.paid AS "paidUnits",
        SUM(expected.refused) OVER (${OF_VARIANT}) AS "allRefused", SUM(expected.paid) OVER (${OF_VARIANT}) AS "allPaid",
        SUM(expected.refused) OVER (${DEARER_FIRST}) - expected.refused AS "refusedBefore",
        SUM(expected.paid) OVER (${DEARER_FIRST}) - expected.paid AS "paidBefore"
      FROM (${expectedSql(parameters)}) expected
    ) counted
  ) shared`;

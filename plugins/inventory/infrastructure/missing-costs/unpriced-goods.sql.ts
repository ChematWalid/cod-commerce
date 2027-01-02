import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import { inRangeSql, type ProfitParameters, reachedBuyerSql } from '@cod/shared';
import { costedUnitsSql } from '../profit/costed-units.sql';
import { IS_STOCK_LOST, UNITS_GONE } from '../profit/stock-lost.sql';

const ofOrder = (table: string, order: string): string =>
  `${table}."businessId" = ordered."businessId" AND ${table}."storeId" = ordered."storeId" AND ${table}."codOrderId" = ${order}`;

const ORDER_OF_MOVE = `ordered."businessId" = move."businessId" AND ordered."storeId" = move."storeId"
  AND ordered.id = move."codOrderId"`;

const CAME_BACK_IN_PARCEL = `EXISTS (
    SELECT 1 FROM goods_back goods
    JOIN return_record returned ON returned."businessId" = goods."businessId" AND returned."storeId" = goods."storeId"
      AND returned."codOrderId" = goods."codOrderId" AND returned.id = goods."returnId"
    WHERE goods."businessId" = move."businessId" AND goods."storeId" = move."storeId"
      AND goods."codOrderId" = move."codOrderId" AND goods."variantId" = move."variantId"
      AND goods."reversedAt" IS NULL AND returned."parcelId" = parcel.id)`;

const IN_A_PARCEL_LOST_KEPT_OR_BACK = `EXISTS (
  SELECT 1 FROM parcel
  WHERE parcel."businessId" = move."businessId" AND parcel."storeId" = move."storeId"
    AND parcel."codOrderId" = move."codOrderId" AND parcel."fulfilmentId" = move."fulfilmentId"
    AND parcel.state = 'dispatched'
    AND (ordered."lostAt" IS NOT NULL OR ${reachedBuyerSql('ordered')} OR ${CAME_BACK_IN_PARCEL}))`;

const LEFT = `move.units > 0
  AND (sent.state NOT IN ('Pending', 'Cancelled') OR (sent.state = 'Cancelled' AND ${IN_A_PARCEL_LOST_KEPT_OR_BACK}))`;
const LEFT_WITHOUT_COST = `${LEFT} AND move."unitCost" IS NULL`;

const IS_GONE_FOR_GOOD = `(ordered."lostAt" IS NOT NULL OR ${reachedBuyerSql('ordered')} OR EXISTS (
    SELECT 1 FROM goods_back goods
    WHERE ${ofOrder('goods', 'ordered.id')} AND goods."variantId" = unit."variantId"
      AND goods."reversedAt" IS NULL AND goods."damagedQty" + goods."writtenOffQty" > 0))`;

interface StoreParameters {
  readonly business: string;
  readonly stores: string;
  readonly variant?: string;
}

const ofStores = (alias: string, { business, stores, variant }: StoreParameters): string =>
  `${alias}."businessId" = ${business} AND ${alias}."storeId" = ANY(${stores}::bigint[])
    ${variant === undefined ? '' : `AND ${alias}."variantId" = ${variant}::int`}`;

/** Goods that ended without the stock books hearing that they left, at a price nobody told. */
const unrecordedSql = ({ business, stores }: Omit<StoreParameters, 'variant'>): string => `
  SELECT unit."storeId", unit."variantId", unit."codOrderId", unit."orderedUnits" AS units,
    COALESCE(unit."componentId", unit."itemId") AS "lineId"
  FROM (${orderUnitsWorthSql({ business })}) unit
  JOIN cod_order ordered ON ordered."businessId" = ${business} AND ordered."storeId" = unit."storeId"
    AND ordered.id = unit."codOrderId"
  LEFT JOIN goods_out dispatched ON ${ofOrder('dispatched', 'ordered.id')} AND dispatched."variantId" = unit."variantId"
  WHERE unit."storeId" = ANY(${stores}::bigint[]) AND dispatched."unitCost" IS NULL AND ${IS_GONE_FOR_GOOD}
    AND NOT EXISTS (SELECT 1 FROM goods_move move
      JOIN fulfillment sent ON sent.id = move."fulfilmentId"
      WHERE ${ofOrder('move', 'ordered.id')} AND move."variantId" = unit."variantId" AND ${LEFT})`;

const inOrdersSql = (parameters: StoreParameters): string => `
  SELECT move."storeId", move."variantId", move."codOrderId", move.units, NULL::bigint AS "movementId", 0 AS "lostUnits"
  FROM goods_move move
  JOIN fulfillment sent ON sent.id = move."fulfilmentId"
  JOIN cod_order ordered ON ${ORDER_OF_MOVE}
  WHERE ${ofStores('move', parameters)} AND ${LEFT_WITHOUT_COST}
  UNION ALL
  SELECT unrecorded."storeId", unrecorded."variantId", unrecorded."codOrderId", unrecorded.units, NULL, 0
  FROM (${unrecordedSql(parameters)}) unrecorded
  ${parameters.variant === undefined ? '' : `WHERE unrecorded."variantId" = ${parameters.variant}::int`}`;

/** What lacks a buy price: one row for each time a variant left with an order, and for each change of its shelf. */
export const unpricedGoodsSql = (parameters: StoreParameters): string => `${inOrdersSql(parameters)}
  UNION ALL
  SELECT movement."storeId", movement."variantId", NULL, 0, movement.id, ${UNITS_GONE}
  FROM inventory_movement movement
  WHERE ${ofStores('movement', parameters)} AND movement."variantId" IS NOT NULL AND ${IS_STOCK_LOST}
    AND movement."unitCost" IS NULL`;

/** The variants the profit report of a range counts as free; those of an order whose goods are on no record all count. */
export const freeInReportSql = (range: ProfitParameters): string => `
  SELECT costed."storeId", COALESCE(costed."variantId", unit."variantId") AS "variantId"
  FROM (${costedUnitsSql(range)}) costed
  LEFT JOIN (${orderUnitsWorthSql(range)}) unit ON costed."variantId" IS NULL AND unit."storeId" = costed."storeId"
    AND unit."codOrderId" = costed."codOrderId"
  WHERE costed."isUnknown"
  UNION
  SELECT movement."storeId", movement."variantId" FROM inventory_movement movement
  WHERE movement."businessId" = ${range.business} AND ${IS_STOCK_LOST} AND movement."unitCost" IS NULL
    AND movement."variantId" IS NOT NULL AND ${inRangeSql(range, 'movement."recordedAt"')}`;

export const FILL_MOVES_SQL = `
  WITH filled AS (
    UPDATE goods_move move SET "unitCost" = $4::int, "costFilledAt" = $5::timestamptz
    FROM fulfillment sent, cod_order ordered
    WHERE move."businessId" = $1 AND move."storeId" = $2 AND move."variantId" = $3::int
      AND sent.id = move."fulfilmentId" AND ${ORDER_OF_MOVE} AND ${LEFT_WITHOUT_COST}
    RETURNING move."codOrderId"
  )
  UPDATE goods_out goods SET "unitCost" = $4::int
  WHERE goods."businessId" = $1 AND goods."storeId" = $2 AND goods."variantId" = $3::int
    AND goods."unitCost" IS NULL AND goods."codOrderId" IN (SELECT filled."codOrderId" FROM filled)`;

const IS_FILLED_VARIANT = 'unrecorded."variantId" = $3::int';

export const FILL_UNRECORDED_SQL = `
  WITH unrecorded AS MATERIALIZED (${unrecordedSql({ business: '$1::bigint', stores: 'ARRAY[$2]' })})
  INSERT INTO goods_out AS known
    (id, "businessId", "storeId", "codOrderId", "variantId", "outQty", "isCounted", "unitCost", "costFilledAt")
  SELECT MIN(unrecorded."lineId"), $1::bigint, unrecorded."storeId", unrecorded."codOrderId", unrecorded."variantId",
    SUM(unrecorded.units), FALSE, CASE WHEN ${IS_FILLED_VARIANT} THEN $4::int END,
    CASE WHEN ${IS_FILLED_VARIANT} THEN $5::timestamptz END
  FROM unrecorded
  WHERE unrecorded."codOrderId" IN (SELECT unrecorded."codOrderId" FROM unrecorded WHERE ${IS_FILLED_VARIANT})
  GROUP BY unrecorded."storeId", unrecorded."codOrderId", unrecorded."variantId"
  ON CONFLICT ("businessId", "codOrderId", "variantId") DO UPDATE
    SET "unitCost" = EXCLUDED."unitCost", "costFilledAt" = EXCLUDED."costFilledAt"
    WHERE known."unitCost" IS NULL AND EXCLUDED."unitCost" IS NOT NULL`;

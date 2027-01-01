import { PACK_PRODUCT_TYPE } from '../domain/constants';
import { DEFAULT_PRODUCT_SETTINGS } from '../domain/product-settings';
import { canBePackedSql, pinnedElsewhereSql } from './pack-choices.sql';

interface ProductOf {
  readonly productId: string;
  readonly businessId: string;
  readonly storeId: string;
}

interface SoldOutOf extends ProductOf {
  readonly channelId: string;
}

/** Whether a variant's stock is counted, for a statement of another plugin that joins `product_variant`. */
export const isCountedSql = (variant: string): string => `(${variant}."trackInventory" = 'TRUE'
  OR (${variant}."trackInventory" = 'INHERIT' AND (SELECT bool_or(shop."trackInventory") FROM "global_settings" shop)))`;

const unitsLeftSql = (variant: string): string => `CASE WHEN ${isCountedSql(variant)} THEN COALESCE((
  SELECT sum(level."stockOnHand" - level."stockAllocated") FROM "stock_level" level
  WHERE level."productVariantId" = ${variant}."id"), 0) END`;

const storedOr = (setting: 'soldOut' | 'allowOutOfStockOrders'): string =>
  `COALESCE(settings."${setting}", ${String(DEFAULT_PRODUCT_SETTINGS[setting])})`;

const stockStateSql = ({ productId, businessId, storeId }: ProductOf): string => `
SELECT own."isPack", stock."countedFromStock", stock."unitsLeft", stock."shownIds",
  stock."countedFromStock" AND stock."isEmpty" AS "isEmpty",
  ${storedOr('soldOut')} AND NOT stock."countedFromStock" AS "isSwitchedOff",
  ${storedOr('allowOutOfStockOrders')} AS "sellsWhenOut"
FROM (
  SELECT item."id", COALESCE(item."customFieldsType" = '${PACK_PRODUCT_TYPE}', false) AS "isPack"
  FROM "product" item WHERE item."id" = ${productId}
) own
CROSS JOIN LATERAL (
  WITH unit AS MATERIALIZED (
    SELECT variant."id", variant."customFieldsIshidden" IS NOT TRUE AS "isVisible",
      CASE WHEN NOT own."isPack" THEN ${unitsLeftSql('variant')} END AS "left"
    FROM "product_variant" variant
    WHERE variant."productId" = own."id" AND variant."deletedAt" IS NULL
  )
  SELECT COALESCE(bool_and(unit."left" IS NOT NULL) FILTER (WHERE unit."isVisible"), false) AS "countedFromStock",
    COALESCE(bool_and(unit."left" <= 0) FILTER (WHERE unit."isVisible"), false) AS "isEmpty",
    COALESCE(json_object_agg(unit."id", unit."left") FILTER (WHERE unit."left" IS NOT NULL), '{}') AS "unitsLeft",
    array_agg(unit."id"::text) FILTER (WHERE unit."isVisible") AS "shownIds"
  FROM unit
) stock
LEFT JOIN "catalog_product_settings" settings ON settings."businessId" = ${businessId}
  AND settings."storeId" = ${storeId} AND settings."productId" = own."id"`;

const CHOICE = { held: 'held', variant: 'choice' };
const LEFT_OF_CHOICE = `(goods."unitsLeft" ->> choice."id"::text)::float8`;

const shortPacksSql = ({ productId, businessId, storeId, channelId }: SoldOutOf): string => `
WITH places AS MATERIALIZED (
  SELECT place.* FROM "catalog_pack_option" place
  WHERE place."businessId" = ${businessId} AND place."storeId" = ${storeId} AND place."packProductId" = ${productId}
), goods AS MATERIALIZED (
  SELECT packed."productId", state."unitsLeft", state."isSwitchedOff", state."sellsWhenOut"
  FROM (SELECT DISTINCT places."productId" FROM places) packed
  CROSS JOIN LATERAL (${stockStateSql({ productId: 'packed."productId"', businessId, storeId })}) state
), filled AS (
  SELECT held."packVariantId"::text AS "packVariantId", goods."sellsWhenOut",
    sum(CASE WHEN goods."isSwitchedOff" THEN 0
      WHEN ${LEFT_OF_CHOICE} IS NULL THEN 'infinity'::float8
      ELSE greatest(${LEFT_OF_CHOICE} - ${pinnedElsewhereSql(CHOICE, 'places')}, 0) END) < held."quantity" AS "isShort"
  FROM places held
  JOIN goods ON goods."productId" = held."productId"
  JOIN "product_variant" choice ON ${canBePackedSql(CHOICE, channelId)}
  GROUP BY held."packVariantId", held."position", held."quantity", goods."sellsWhenOut"
)
SELECT COALESCE(array_agg(DISTINCT filled."packVariantId") FILTER (WHERE filled."isShort"), '{}') AS "shortPacks",
  COALESCE(array_agg(DISTINCT filled."packVariantId")
    FILTER (WHERE filled."isShort" AND NOT filled."sellsWhenOut"), '{}') AS "stoppedPacks"
FROM filled`;

export const saleStateSql = (product: SoldOutOf): string => `
SELECT state."isPack", state."countedFromStock", state."isSwitchedOff", state."unitsLeft",
  packs."shortPacks", packs."stoppedPacks",
  state."isSwitchedOff" OR state."isEmpty" OR COALESCE(state."shownIds" <@ packs."shortPacks", false) AS "soldOut"
FROM (${stockStateSql(product)}) state
CROSS JOIN (${shortPacksSql(product)}) packs`;

export const soldOutSql = (product: SoldOutOf): string =>
  `(SELECT state."soldOut" FROM (${saleStateSql(product)}) state)`;

interface SoldOutOf {
  readonly productId: string;
  readonly businessId: string;
  readonly storeId: string;
}

/** Whether a variant's stock is counted, for a statement of another plugin that joins `product_variant`. */
export const isCountedSql = (variant: string): string => `(${variant}."trackInventory" = 'TRUE'
  OR (${variant}."trackInventory" = 'INHERIT' AND (SELECT bool_or(shop."trackInventory") FROM "global_settings" shop)))`;

const unitsLeftSql = (variant: string): string => `CASE WHEN ${isCountedSql(variant)} THEN COALESCE((
  SELECT sum(level."stockOnHand" - level."stockAllocated") FROM "stock_level" level
  WHERE level."productVariantId" = ${variant}."id"), 0) END`;

export const saleStateSql = ({ productId, businessId, storeId }: SoldOutOf): string => `
SELECT stock."countedFromStock", stock."unitsLeft",
  CASE WHEN stock."countedFromStock" THEN stock."isEmpty" ELSE switch."isOn" END AS "soldOut"
FROM (
  SELECT COALESCE(bool_and(item."unitsLeft" IS NOT NULL) FILTER (WHERE item."isVisible"), false) AS "countedFromStock",
    COALESCE(bool_and(item."unitsLeft" <= 0) FILTER (WHERE item."isVisible"), false) AS "isEmpty",
    COALESCE(json_object_agg(item."id", item."unitsLeft") FILTER (WHERE item."unitsLeft" IS NOT NULL), '{}')
      AS "unitsLeft"
  FROM (
    SELECT variant."id", variant."customFieldsIshidden" IS NOT TRUE AS "isVisible",
      ${unitsLeftSql('variant')} AS "unitsLeft"
    FROM "product_variant" variant
    WHERE variant."productId" = ${productId} AND variant."deletedAt" IS NULL
  ) item
) stock
CROSS JOIN (
  SELECT COALESCE((
    SELECT settings."soldOut" FROM "catalog_product_settings" settings
    WHERE settings."businessId" = ${businessId} AND settings."storeId" = ${storeId}
      AND settings."productId" = ${productId}), false) AS "isOn"
) switch`;

export const soldOutSql = (product: SoldOutOf): string =>
  `(SELECT state."soldOut" FROM (${saleStateSql(product)}) state)`;

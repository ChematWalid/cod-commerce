import type { ProfitParameters } from '@cod/shared';

/** The units of a business's orders, one row per line or product of a pack, with their worth; `productId` is what the line sold, the pack itself for what is in it. */
export const orderUnitsWorthSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT line."storeId", line."codOrderId", line.id AS "itemId", packed.id AS "componentId", line."productId",
    unit."variantId", unit.ordered AS "orderedUnits", unit.accepted AS "acceptedUnits", unit.worth AS "orderedWorth",
    unit.worth * unit.accepted / unit.ordered AS "acceptedWorth"
  FROM cod_order_item line
  LEFT JOIN cod_order_item_component packed ON packed."businessId" = line."businessId"
    AND packed."storeId" = line."storeId" AND packed."itemId" = line.id
  CROSS JOIN LATERAL (
    SELECT COALESCE(packed."variantId", line."variantId") AS "variantId",
      COALESCE(packed.quantity, line.quantity) AS ordered,
      CASE WHEN packed.id IS NULL THEN COALESCE(line."acceptedQuantity", line.quantity)
        ELSE COALESCE(packed."acceptedQuantity", packed.quantity) END AS accepted,
      COALESCE(packed."shareTotal", line."totalPrice")::bigint AS worth
  ) unit
  WHERE line."businessId" = ${business}`;

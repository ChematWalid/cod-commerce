import { orderUnitsWorthSql } from '@cod/plugin-order-intake';
import type { ProfitParameters } from '@cod/shared';

export const pricedUnitsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT unit.*, sent."unitCost", COALESCE(sent."isCounted", FALSE) AS "isCounted"
  FROM (${orderUnitsWorthSql({ business })}) unit
  LEFT JOIN goods_out sent ON sent."businessId" = ${business} AND sent."storeId" = unit."storeId"
    AND sent."codOrderId" = unit."codOrderId" AND sent."variantId" = unit."variantId"`;

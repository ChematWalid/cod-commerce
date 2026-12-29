import { HELD_UNITS_SQL, SOLD_UNITS_SQL } from '@cod/plugin-order-intake';

export const openHoldsSql = (among: string): string => `
  SELECT line."productVariantId" AS "variantId",
    sum(LEAST(GREATEST(moved.held, 0), GREATEST(line.quantity - moved.sold, 0)))::int AS units
  FROM cod_order o
  JOIN order_line line ON line."orderId" = o."orderId"
  CROSS JOIN LATERAL (
    SELECT ${HELD_UNITS_SQL} AS held, ${SOLD_UNITS_SQL} AS sold FROM stock_movement WHERE "orderLineId" = line.id
  ) moved
  WHERE o."businessId" = $1 AND o.status = ANY($2::text[]) AND ${among}
  GROUP BY line."productVariantId"`;

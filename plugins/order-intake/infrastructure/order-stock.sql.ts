import { isCountedSql } from '@cod/plugin-catalog';
import { STATES_WITH_GOODS_TO_SEND } from '../domain/order-line-stock';
import { HELD_UNITS_SQL, SOLD_UNITS_SQL } from './vendure/held-units';

interface OrdersToRead {
  readonly businessId: string;
  readonly among: string;
}

const STATES = STATES_WITH_GOODS_TO_SEND.map((state) => `'${state}'`).join(', ');

export const orderStockSql = ({ businessId, among }: OrdersToRead): string => `
  SELECT wanted."codOrderId", wanted."variantId", wanted.ordered, wanted."useGlobalOutOfStockThreshold",
    wanted."outOfStockThreshold", stock."onShelf", stock.free, unsent.needed, unsent.unheld,
    unsent.unheld > stock.free AS "isShort"
  FROM (
    SELECT own.id AS "codOrderId", own."orderId", variant.id AS "variantId", variant."useGlobalOutOfStockThreshold",
      variant."outOfStockThreshold", sum(line.quantity)::int AS ordered
    FROM cod_order own
    JOIN order_line line ON line."orderId" = own."orderId"
    JOIN product_variant variant ON variant.id = line."productVariantId" AND ${isCountedSql('variant')}
    WHERE own."businessId" = ${businessId} AND own.status IN (${STATES}) AND ${among}
    GROUP BY own.id, own."orderId", variant.id
  ) wanted
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(level."stockOnHand"), 0)::int AS "onShelf",
      COALESCE(sum(level."stockOnHand" - level."stockAllocated"), 0)::int AS free
    FROM stock_level level
    WHERE level."productVariantId" = wanted."variantId"
  ) stock
  CROSS JOIN LATERAL (
    SELECT sum(rest.units)::int AS needed,
      sum(CASE WHEN rest.units > 0 THEN GREATEST(0, rest.units - rest.held) ELSE 0 END)::int AS unheld
    FROM (
      SELECT line.quantity - moved.sold AS units, moved.held
      FROM order_line line
      CROSS JOIN LATERAL (
        SELECT ${HELD_UNITS_SQL} AS held, ${SOLD_UNITS_SQL} AS sold
        FROM stock_movement
        WHERE "orderLineId" = line.id
      ) moved
      WHERE line."orderId" = wanted."orderId" AND line."productVariantId" = wanted."variantId"
    ) rest
  ) unsent
  WHERE unsent.needed > 0`;

export const shortOrderIdsSql = ({ businessId, among }: OrdersToRead): string => `
  SELECT stock."codOrderId" FROM (${orderStockSql({ businessId, among })}) stock
  WHERE stock.ordered > stock.free AND stock."isShort"`;

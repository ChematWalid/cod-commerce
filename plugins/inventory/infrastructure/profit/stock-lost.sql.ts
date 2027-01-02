import { businessDaySql, type ProfitParameters, profitRowSql, quotedListSql } from '@cod/shared';
import { STOCK_LOST_REASONS } from '../../domain/constants';

export const IS_STOCK_LOST = `movement.bucket = 'shelf' AND movement.reason IN (${quotedListSql(STOCK_LOST_REASONS)})`;
export const UNITS_GONE = `(CASE movement.direction WHEN 'in' THEN -movement.quantity ELSE movement.quantity END)::bigint`;

/** Profit rows of units stolen, spoiled or given away on the shelf between two instants, each at the price of its own movement. */
export const stockLostSql = ({ business, from, before }: ProfitParameters): string => `
  ${profitRowSql({
    line: 'stock-lost',
    storeId: 'movement."storeId"',
    day: businessDaySql('movement."recordedAt"'),
    amount: `-${UNITS_GONE} * COALESCE(movement."unitCost", 0)`,
    productId: 'movement."productId"',
    packagingId: 'movement."packagingId"',
    isUnknown: 'movement."unitCost" IS NULL',
  })}
  FROM inventory_movement movement
  WHERE movement."businessId" = ${business} AND ${IS_STOCK_LOST}
    AND movement."recordedAt" >= ${from} AND movement."recordedAt" < ${before}`;

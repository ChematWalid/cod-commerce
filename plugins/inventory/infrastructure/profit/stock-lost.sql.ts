import { businessDaySql, type ProfitParameters, profitRowSql } from '@cod/shared';
import { STOCK_LOST_REASONS } from '../../domain/constants';

const REASONS = STOCK_LOST_REASONS.map((reason) => `'${reason}'`).join(', ');

/** Profit rows of units stolen, spoiled or given away on the shelf between two instants, each at the price of its own movement. */
export const stockLostSql = ({ business, from, before }: ProfitParameters): string => `
  ${profitRowSql({
    line: 'stock-lost',
    storeId: 'movement."storeId"',
    day: businessDaySql('movement."recordedAt"'),
    amount: `(CASE movement.direction WHEN 'in' THEN movement.quantity ELSE -movement.quantity END)::bigint
      * COALESCE(movement."unitCost", 0)`,
    splitBy: 'product',
    detail: 'movement."productId"',
    isUnknown: 'movement."unitCost" IS NULL',
  })}
  FROM inventory_movement movement
  WHERE movement."businessId" = ${business} AND movement.bucket = 'shelf' AND movement.reason IN (${REASONS})
    AND movement."recordedAt" >= ${from} AND movement."recordedAt" < ${before}`;

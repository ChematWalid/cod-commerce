import { businessDaySql, type ProfitParameters, profitRowSql } from '@cod/shared';
import { costedUnitsSql } from './costed-units.sql';

const ROW = {
  storeId: 'costed."storeId"',
  codOrderId: 'costed."codOrderId"',
  itemId: 'costed."itemId"',
  returnId: 'costed."returnId"',
  productId: 'costed."productId"',
  day: businessDaySql('costed.at'),
  amount: 'costed.amount',
  isUnknown: 'costed."isUnknown"',
} as const;

/** Profit rows of what sold goods cost between two instants, less those back on the shelf, and of unsold goods that are gone for good (D6405, D6439). */
export const goodsCostSql = (parameters: ProfitParameters): string => `
  WITH costed AS (${costedUnitsSql(parameters)})
  ${profitRowSql({ line: 'goods-cost', ...ROW })} FROM costed WHERE NOT costed."isLoss"
  UNION ALL
  ${profitRowSql({ line: 'goods-lost', ...ROW, splitBy: 'ordered' })} FROM costed WHERE costed."isLoss"`;

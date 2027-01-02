import type { ProfitParameters } from '@cod/shared';

/** The units each processed return of a business expected, one row per line or product of a pack, and when it was processed. */
export const processedReturnsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT returned."storeId", returned."codOrderId", returned.id AS "returnId", returned.kind, returned."processedAt",
    item."itemId", item."componentId", item."variantId", item.quantity, item."refusedQuantity"
  FROM return_record returned
  JOIN return_record_item item ON item."businessId" = returned."businessId" AND item."storeId" = returned."storeId"
    AND item."returnId" = returned.id
  WHERE returned."businessId" = ${business} AND returned.state = 'processed'`;

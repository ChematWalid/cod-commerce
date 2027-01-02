import type { ProfitParameters } from '@cod/shared';

/** The units of its original (`codOrderId`) that each exchange of a business replaced, by its latest return, whatever the state of that. */
export const replacedUnitsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT returned."storeId", returned."exchangeOrderId", returned."codOrderId", item."itemId", item."componentId",
    item.quantity
  FROM return_record returned
  JOIN return_record_item item ON item."businessId" = returned."businessId" AND item."storeId" = returned."storeId"
    AND item."returnId" = returned.id
  WHERE returned."businessId" = ${business} AND returned."exchangeOrderId" IS NOT NULL
    AND NOT EXISTS (
      SELECT FROM return_record later
      WHERE later."businessId" = returned."businessId" AND later."exchangeOrderId" = returned."exchangeOrderId"
        AND later.id > returned.id)`;

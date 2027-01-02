import type { ProfitParameters } from '@cod/shared';

/** The units missing from each return of a business that never turned up, settled or not, by return and variant. */
export const neverFoundSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  SELECT goods."storeId", goods."returnId", goods."variantId", goods."missingQty" + goods."writtenOffQty" AS units
  FROM goods_back goods
  WHERE goods."businessId" = ${business}`;

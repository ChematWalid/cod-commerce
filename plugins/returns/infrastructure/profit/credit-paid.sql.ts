import { type ProfitParameters, reachedBuyerSql } from '@cod/shared';

const IS_ITS_EXCHANGE = `exchanged."storeId" = original."storeId" AND exchanged."exchangeOfOrderId" = original.id`;

/** The exchanges of a business whose credit was paid: every order before them in their chain reached the buyer (D6322). */
export const creditPaidSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  WITH RECURSIVE exchanged AS MATERIALIZED (
    SELECT o."storeId", o.id, o."exchangeOfOrderId" FROM cod_order o
    WHERE o."businessId" = ${business} AND o."exchangeOfOrderId" IS NOT NULL
  ), paid AS (
    SELECT exchanged."storeId", exchanged.id AS "codOrderId"
    FROM exchanged
    JOIN cod_order original ON original."businessId" = ${business} AND ${IS_ITS_EXCHANGE}
    WHERE original."exchangeOfOrderId" IS NULL AND ${reachedBuyerSql('original')}
    UNION ALL
    SELECT exchanged."storeId", exchanged.id
    FROM paid
    JOIN cod_order original ON original."businessId" = ${business} AND original."storeId" = paid."storeId"
      AND original.id = paid."codOrderId" AND ${reachedBuyerSql('original')}
    JOIN exchanged ON ${IS_ITS_EXCHANGE}
  )
  SELECT paid."storeId", paid."codOrderId" FROM paid`;

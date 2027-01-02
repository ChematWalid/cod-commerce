import { type ProfitParameters, reachedBuyerSql } from '@cod/shared';

const EXCHANGED = `exchanged."businessId" = original."businessId" AND exchanged."storeId" = original."storeId"
      AND exchanged."exchangeOfOrderId" = original.id`;

/** The exchanges of a business whose credit was paid: every order before them in their chain reached the buyer (D6322). */
export const creditPaidSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  WITH RECURSIVE paid AS (
    SELECT exchanged."storeId", exchanged.id AS "codOrderId"
    FROM cod_order exchanged
    JOIN cod_order original ON ${EXCHANGED}
    WHERE exchanged."businessId" = ${business} AND exchanged."exchangeOfOrderId" IS NOT NULL
      AND original."exchangeOfOrderId" IS NULL AND ${reachedBuyerSql('original')}
    UNION ALL
    SELECT exchanged."storeId", exchanged.id
    FROM paid
    JOIN cod_order original ON original."businessId" = ${business} AND original."storeId" = paid."storeId"
      AND original.id = paid."codOrderId" AND ${reachedBuyerSql('original')}
    JOIN cod_order exchanged ON ${EXCHANGED}
  )
  SELECT paid."storeId", paid."codOrderId" FROM paid`;

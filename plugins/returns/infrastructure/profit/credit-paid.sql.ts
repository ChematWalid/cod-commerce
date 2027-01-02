import { type ProfitParameters, reachedBuyerSql } from '@cod/shared';

export interface CreditPaidParameters extends Pick<ProfitParameters, 'business'> {
  /** A query of the exchanges to look at, each once: `codOrderId`. */
  readonly exchanges: string;
}

/** Those of some exchanges of a business whose credit was paid: every order before them in their chain reached the buyer (D6322). */
export const creditPaidSql = ({ business, exchanges }: CreditPaidParameters): string => `
  WITH RECURSIVE earlier AS (
    SELECT o."storeId", o.id AS "codOrderId", o."exchangeOfOrderId" AS "originalId"
    FROM (${exchanges}) asked
    JOIN cod_order o ON o."businessId" = ${business} AND o.id = asked."codOrderId"
    WHERE o."exchangeOfOrderId" IS NOT NULL
    UNION ALL
    SELECT earlier."storeId", earlier."codOrderId", original."exchangeOfOrderId"
    FROM earlier
    JOIN cod_order original ON original."businessId" = ${business} AND original."storeId" = earlier."storeId"
      AND original.id = earlier."originalId" AND ${reachedBuyerSql('original')}
  )
  SELECT earlier."storeId", earlier."codOrderId" FROM earlier WHERE earlier."originalId" IS NULL`;

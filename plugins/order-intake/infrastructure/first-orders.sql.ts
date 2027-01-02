/** Every exchange of the business `businessIdSql` as `orderId`, with the first order of its chain as `firstId`. */
export const firstOrdersSql = (businessIdSql: string): string => `SELECT DISTINCT ON (chain."orderId")
    chain."orderId", chain."firstId"
  FROM (
    WITH RECURSIVE earlier AS (
      SELECT own."id" AS "orderId", own."exchangeOfOrderId" AS "firstId", 1 AS "steps"
        FROM "cod_order" own WHERE own."businessId" = ${businessIdSql} AND own."exchangeOfOrderId" IS NOT NULL
      UNION ALL
      SELECT earlier."orderId", previous."exchangeOfOrderId", earlier."steps" + 1
        FROM earlier JOIN "cod_order" previous ON previous."businessId" = ${businessIdSql} AND previous."id" = earlier."firstId"
        WHERE previous."exchangeOfOrderId" IS NOT NULL
    ) SELECT * FROM earlier
  ) chain
  ORDER BY chain."orderId", chain."steps" DESC`;

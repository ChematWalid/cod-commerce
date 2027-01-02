type MadeFor = 'exchangeOfOrderId' | 'foundParcelOfOrderId';

/** Every order of the business `businessIdSql` made for another, as its exchange unless `madeFor` says otherwise, as `orderId`, with the first order of its chain as `firstId`. */
export const firstOrdersSql = (
  businessIdSql: string,
  madeFor: MadeFor = 'exchangeOfOrderId',
): string => `SELECT DISTINCT ON (chain."orderId")
    chain."orderId", chain."firstId"
  FROM (
    WITH RECURSIVE earlier AS (
      SELECT own."id" AS "orderId", own."${madeFor}" AS "firstId", 1 AS "steps"
        FROM "cod_order" own WHERE own."businessId" = ${businessIdSql} AND own."${madeFor}" IS NOT NULL
      UNION ALL
      SELECT earlier."orderId", previous."${madeFor}", earlier."steps" + 1
        FROM earlier JOIN "cod_order" previous ON previous."businessId" = ${businessIdSql} AND previous."id" = earlier."firstId"
        WHERE previous."${madeFor}" IS NOT NULL
    ) SELECT * FROM earlier
  ) chain
  ORDER BY chain."orderId", chain."steps" DESC`;

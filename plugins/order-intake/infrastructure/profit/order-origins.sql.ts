import type { ProfitParameters } from '@cod/shared';

const AD_ID = `"attribution" ->> 'adId'`;

/** The wilaya of each order of a business, and the ad that brought it: for an exchange, and for the order of a found parcel, the ad of the first order of its chain (D6427, D6442). */
export const orderOriginsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  WITH RECURSIVE made AS MATERIALIZED (
    SELECT o.id, COALESCE(o."exchangeOfOrderId", o."foundParcelOfOrderId") AS "madeFor" FROM cod_order o
    WHERE o."businessId" = ${business}
      AND (o."exchangeOfOrderId" IS NOT NULL OR o."foundParcelOfOrderId" IS NOT NULL)
  ), later AS (
    SELECT made.id, first.${AD_ID} AS "adId"
    FROM made
    JOIN cod_order first ON first."businessId" = ${business} AND first.id = made."madeFor"
    WHERE first."exchangeOfOrderId" IS NULL AND first."foundParcelOfOrderId" IS NULL
    UNION ALL
    SELECT made.id, later."adId" FROM later JOIN made ON made."madeFor" = later.id
  )
  SELECT o.id AS "codOrderId", o."wilayaCode",
    CASE WHEN later.id IS NULL THEN o.${AD_ID} ELSE later."adId" END AS "adId"
  FROM cod_order o
  LEFT JOIN later ON later.id = o.id
  WHERE o."businessId" = ${business}`;

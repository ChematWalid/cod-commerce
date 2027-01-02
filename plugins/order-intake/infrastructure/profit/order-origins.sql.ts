import type { ProfitParameters } from '@cod/shared';

const broughtBySql = (order: string): string =>
  `${order}.id AS "firstOrderId", ${order}."attribution" ->> 'adId' AS "adId",
      ${order}."attribution" ->> 'utmCampaign' AS campaign`;

/** The wilaya of each order of a business, and the ad and campaign that brought it, with the order they came with: for an exchange, and for the order of a found parcel, those of the first order of its chain (D6427, D6442). */
export const orderOriginsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  WITH RECURSIVE made AS MATERIALIZED (
    SELECT o.id, COALESCE(o."exchangeOfOrderId", o."foundParcelOfOrderId") AS "madeFor" FROM cod_order o
    WHERE o."businessId" = ${business}
      AND (o."exchangeOfOrderId" IS NOT NULL OR o."foundParcelOfOrderId" IS NOT NULL)
  ), later AS (
    SELECT made.id, ${broughtBySql('first')}
    FROM made
    JOIN cod_order first ON first."businessId" = ${business} AND first.id = made."madeFor"
    WHERE first."exchangeOfOrderId" IS NULL AND first."foundParcelOfOrderId" IS NULL
    UNION ALL
    SELECT made.id, later."firstOrderId", later."adId", later.campaign FROM later JOIN made ON made."madeFor" = later.id
  )
  SELECT o.id AS "codOrderId", o."wilayaCode", later."firstOrderId", later."adId", later.campaign
  FROM later
  JOIN cod_order o ON o."businessId" = ${business} AND o.id = later.id
  UNION ALL
  SELECT o.id, o."wilayaCode", ${broughtBySql('o')}
  FROM cod_order o
  WHERE o."businessId" = ${business} AND o."exchangeOfOrderId" IS NULL AND o."foundParcelOfOrderId" IS NULL`;

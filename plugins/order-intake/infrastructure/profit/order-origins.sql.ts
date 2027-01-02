import type { ProfitParameters } from '@cod/shared';

export interface OrderOriginsParameters extends Pick<ProfitParameters, 'business'> {
  /** A query of the orders to read, each once: `codOrderId`. */
  readonly orders: string;
}

const orderSql = (business: string, id: string): string => `
    CROSS JOIN LATERAL (
      SELECT one."wilayaCode", one."attribution" ->> 'adId' AS "adId",
        COALESCE(one."exchangeOfOrderId", one."foundParcelOfOrderId") AS "madeFor"
      FROM cod_order one WHERE one."businessId" = ${business} AND one.id = ${id} LIMIT 1
    ) o`;

/** The wilaya of each of some orders of a business, and the ad that brought it: for an exchange, and for the order of a found parcel, that of the first order of its chain (D6427, D6442). */
export const orderOriginsSql = ({ business, orders }: OrderOriginsParameters): string => `
  WITH RECURSIVE earlier AS (
    SELECT asked."codOrderId", o."wilayaCode", o."adId", o."madeFor"
    FROM (${orders}) asked${orderSql(business, 'asked."codOrderId"')}
    UNION ALL
    SELECT earlier."codOrderId", earlier."wilayaCode", o."adId", o."madeFor"
    FROM earlier${orderSql(business, 'earlier."madeFor"')}
  )
  SELECT earlier."codOrderId", earlier."wilayaCode", earlier."adId" FROM earlier WHERE earlier."madeFor" IS NULL`;

/** The campaign name the newest order that the ad `ad` itself brought to a business came with, spam left out (D6427). */
export const campaignOfAdSql = ({
  business,
  ad,
}: Pick<ProfitParameters, 'business'> & { readonly ad: string }): string => `
  SELECT brought."attribution" ->> 'utmCampaign' FROM cod_order brought
  WHERE brought."businessId" = ${business} AND brought."attribution" ->> 'adId' = ${ad}
    AND brought."exchangeOfOrderId" IS NULL AND brought."foundParcelOfOrderId" IS NULL AND NOT brought."isSpam"
  ORDER BY brought.id DESC LIMIT 1`;

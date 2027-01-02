import type { ProfitParameters } from '@cod/shared';

const AD_ID = `"attribution" ->> 'adId'`;
const MADE_FOR = 'COALESCE(made."exchangeOfOrderId", made."foundParcelOfOrderId")';
const madeForSql = (orderId: string, business: string): string =>
  `JOIN cod_order made ON made."businessId" = ${business} AND ${MADE_FOR} = ${orderId}`;

/** The wilaya of each order of a business, and the ad that brought it: for an exchange, and for the order of a found parcel, the ad of the first order of its chain (D6427, D6442). */
export const orderOriginsSql = ({ business }: Pick<ProfitParameters, 'business'>): string => `
  WITH RECURSIVE later AS (
    SELECT made.id, first.${AD_ID} AS "adId"
    FROM cod_order first
    ${madeForSql('first.id', business)}
    WHERE first."businessId" = ${business} AND first."exchangeOfOrderId" IS NULL
      AND first."foundParcelOfOrderId" IS NULL
    UNION ALL
    SELECT made.id, later."adId" FROM later ${madeForSql('later.id', business)}
  )
  SELECT o.id AS "codOrderId", o."wilayaCode",
    CASE WHEN later.id IS NULL THEN o.${AD_ID} ELSE later."adId" END AS "adId"
  FROM cod_order o
  LEFT JOIN later ON later.id = o.id
  WHERE o."businessId" = ${business}`;

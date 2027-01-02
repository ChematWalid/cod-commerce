import { type OrderChanges, orderChangesSql, type ProfitParameters } from '@cod/shared';

export type EndChangesParameters = ProfitParameters & Pick<OrderChanges, 'processedReturns'>;

const correctedSql = ({ business, before }: ProfitParameters): string => `
    SELECT correction."storeId", ended."codOrderId", ARRAY[ended."endedAt"] AS days,
      correction."correctedAt" AS "recordedAt", TRUE AS "movesReturns"
    FROM parcel_end_correction correction
    JOIN parcel_end ended ON ended."businessId" = correction."businessId" AND ended."storeId" = correction."storeId"
      AND ended."parcelId" = correction."parcelId" AND ended.id = correction."endId"
    WHERE correction."businessId" = ${business} AND correction."correctedAt" >= ${before}`;

const MARKED_BY_HAND_AT = `CASE WHEN o.status = 'Delivered' THEN o."statusSince" END`;

const toldSql = ({ business, before }: ProfitParameters): string => `
    SELECT ended."storeId", ended."codOrderId", ARRAY[ended."endedAt", ${MARKED_BY_HAND_AT}] AS days,
      ended."recordedAt", COALESCE(correction."correctedAt" < ${before}, TRUE) AS "movesReturns"
    FROM parcel_end ended
    JOIN cod_order o ON o."businessId" = ended."businessId" AND o."storeId" = ended."storeId"
      AND o.id = ended."codOrderId"
    LEFT JOIN parcel_end_correction correction ON correction."businessId" = ended."businessId"
      AND correction."storeId" = ended."storeId" AND correction."parcelId" = ended."parcelId"
      AND correction.id = ended."afterCorrectionId"
    WHERE ended."businessId" = ${business} AND ended."recordedAt" >= ${before}`;

/** What changed the figures between two instants after that range ended: parcel ends corrected, and ends told late (D6438). */
export const endChangesSql = ({ processedReturns, ...parameters }: EndChangesParameters): string =>
  [
    orderChangesSql(parameters, { kind: 'end-corrected', causes: correctedSql(parameters), processedReturns }),
    orderChangesSql(parameters, { kind: 'end-told-late', causes: toldSql(parameters), processedReturns }),
  ].join('\n  UNION ALL');

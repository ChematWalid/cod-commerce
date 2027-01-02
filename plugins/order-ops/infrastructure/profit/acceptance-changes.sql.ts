import { collectedAtSql, type OrderChanges, orderChangesSql, type ProfitParameters } from '@cod/shared';

export type AcceptanceChangesParameters = ProfitParameters & Pick<OrderChanges, 'processedReturns'>;

const saidSql = ({ business, before }: ProfitParameters): string => `
    SELECT said."storeId", said."codOrderId", ARRAY[${collectedAtSql('o')}] AS days, said."occurredAt" AS "recordedAt",
      TRUE AS "movesReturns"
    FROM order_event said
    JOIN cod_order o ON o."businessId" = said."businessId" AND o."storeId" = said."storeId" AND o.id = said."codOrderId"
    WHERE said."businessId" = ${business} AND said.kind = 'acceptance' AND said."occurredAt" >= ${before}`;

/** What changed the figures between two instants after that range ended: what buyers kept or paid, said, corrected or taken back (D6438). */
export const acceptanceChangesSql = ({ processedReturns, ...parameters }: AcceptanceChangesParameters): string =>
  orderChangesSql(parameters, { kind: 'acceptance-changed', causes: saidSql(parameters), processedReturns });

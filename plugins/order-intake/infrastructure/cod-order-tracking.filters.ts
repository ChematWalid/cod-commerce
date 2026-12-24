import type { CodOrderTrackingFilter } from '../domain/cod-order-list-filter';

/** A where clause and its own parameters. */
export type Clause = readonly [sql: string, parameters?: Record<string, unknown>];

const statusClause = (alias: string, statuses: readonly string[], index: number): Clause => {
  const parameter = `trackingStatuses${String(index)}`;
  return statuses.length === 0
    ? ['FALSE']
    : [`${alias}."trackingStatus" IN (:...${parameter})`, { [parameter]: [...statuses] }];
};

/**
 * A payment is followed from delivery on; a delivered order nobody paid out yet is awaiting it (D5209). An exchange whose
 * credit covers its total collected nothing, so it awaits nothing (P5.S3).
 */
const payoutClause = (alias: string, payout: NonNullable<CodOrderTrackingFilter['payout']>): Clause =>
  payout === 'awaiting'
    ? [
        `(${alias}."trackingStatus" = 'delivered' AND (${alias}."payoutState" IS NULL OR ${alias}."payoutState" = :payout)
          AND (${alias}."exchangeCredit" IS NULL OR ${alias}."exchangeCredit" < ${alias}."total"))`,
        { payout },
      ]
    : [`${alias}."payoutState" = :payout`, { payout }];

/** The dispatched rows the tracking filter keeps; its number search is joined to the order search by the caller. */
export function trackingClauses(alias: string, filter: CodOrderTrackingFilter): Clause[] {
  const { late, payout, carrierAccountIds, dispatchedFrom, dispatchedBefore } = filter;
  const clauses: (Clause | false)[] = [
    [`${alias}."dispatchedAt" IS NOT NULL`],
    ...filter.statusSets.map((statuses, index) => statusClause(alias, statuses, index)),
    late === true && [`${alias}."lateSince" IS NOT NULL`],
    payout !== undefined && payoutClause(alias, payout),
    carrierAccountIds !== undefined &&
      (carrierAccountIds.length === 0
        ? ['FALSE']
        : [`${alias}."carrierAccountId" IN (:...carrierIds)`, { carrierIds: [...carrierAccountIds] }]),
    dispatchedFrom !== undefined && [`${alias}."dispatchedAt" >= :dispatchedFrom`, { dispatchedFrom }],
    dispatchedBefore !== undefined && [`${alias}."dispatchedAt" < :dispatchedBefore`, { dispatchedBefore }],
  ];
  return clauses.filter((clause): clause is Clause => clause !== false);
}

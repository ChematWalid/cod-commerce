import { PAYOUT_AWAITING } from '@cod/shared';
import { awaitsPayoutSql } from '../domain/awaiting-payout';
import type { CodOrderTrackingFilter } from '../domain/cod-order-list-filter';

/** A where clause and its own parameters. */
export type Clause = readonly [sql: string, parameters?: Record<string, unknown>];

const statusClause = (alias: string, statuses: readonly string[], index: number): Clause => {
  const parameter = `trackingStatuses${String(index)}`;
  return statuses.length === 0
    ? ['FALSE']
    : [`${alias}."trackingStatus" IN (:...${parameter})`, { [parameter]: [...statuses] }];
};

const payoutClause = (alias: string, payout: NonNullable<CodOrderTrackingFilter['payout']>): Clause =>
  payout === PAYOUT_AWAITING ? [awaitsPayoutSql(alias)] : [`${alias}."payoutState" = :payout`, { payout }];

/** The dispatched rows the tracking filter keeps; its number search is joined to the order search by the caller. */
export function trackingClauses(alias: string, filter: CodOrderTrackingFilter): Clause[] {
  const { late, payout, carrierAccountIds, dispatchedFrom, dispatchedBefore } = filter;
  const clauses: (Clause | false)[] = [
    [`${alias}."dispatchedAt" IS NOT NULL`],
    [`${alias}."trackingStatus" IS NOT NULL`],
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

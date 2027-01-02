import { type BusinessId, type DispatchBacklogSource, FINISHED_ORDER_STATES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { DISPATCH_GIVE_UP_MS, DISPATCH_OVERDUE_MARGIN_MS, DISPATCH_WAIT_MS } from '../domain/constants';
import type { OverdueParcel, OverdueParcels, OverdueQuery } from '../domain/ports/overdue-dispatch.port';
import type { DueUnconfirmed } from '../domain/ports/takeover.port';
import { askedByThisDispatchSql, waitingSinceSql } from './dispatch-wait.sql';
import {
  parcelInDoubtSql,
  parcelNotAdoptedSql,
  parcelOfOpenStoreSql,
  parcelSettledAsNoneSql,
  parcelUnconfirmedSql,
} from './parcel-in-doubt.sql';

/** A parcel still dispatching that nobody touched for a while. */
export interface StaleParcel {
  readonly id: string;
  readonly businessId: string;
  readonly attempts: number;
  /** The carrier gave it a number, so only our own shipping is left. */
  readonly accepted: boolean;
  readonly stateAt: Date;
  readonly nextAttemptAt: Date | null;
}

/** Which parcels: untouched, and past their next attempt, since `before`. */
export interface StaleParcelQuery {
  readonly before: Date;
  readonly limit: number;
  readonly after?: { readonly stateAt: Date; readonly id: string } | undefined;
}

const FROM_THE_START = { stateAt: new Date(0), id: '0' };

const STALE_SQL = `SELECT "id"::text AS "id", "businessId"::text AS "businessId", "attempts", "stateAt", "nextAttemptAt",
    "trackingNumber" IS NOT NULL AS "accepted"
  FROM "parcel"
  WHERE "state" = 'dispatching' AND "stateAt" < $1 AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" < $1)
    AND ("stateAt", "id") > ($2, $3::bigint)
  ORDER BY "stateAt", "id"
  LIMIT $4`;

const WAITING_SINCE_SQL = waitingSinceSql('"parcel"');
const PAST_ITS_LIMIT_SQL = `${WAITING_SINCE_SQL}
  <= CASE WHEN ${askedByThisDispatchSql('"parcel"')} THEN $1::timestamptz ELSE $2::timestamptz END`;

const OVERDUE_SQL = `SELECT "id"::text AS "id", "businessId"::text AS "businessId", ${WAITING_SINCE_SQL} AS "since"
  FROM "parcel"
  WHERE "state" = 'dispatching' AND "trackingNumber" IS NULL AND ${PAST_ITS_LIMIT_SQL}
    AND ("claimedUntil" IS NULL OR "claimedUntil" <= $3) AND (${WAITING_SINCE_SQL}, "id") > ($4, $5::bigint)
  ORDER BY "since", "parcel"."id"
  LIMIT $6`;

const COUNT_OVERDUE_SQL = `SELECT count(*) FILTER (WHERE "trackingNumber" IS NULL AND ${PAST_ITS_LIMIT_SQL})::int AS "notAccepted",
    count(*) FILTER (WHERE "trackingNumber" IS NOT NULL AND ${WAITING_SINCE_SQL} <= $3)::int AS "accepted"
  FROM "parcel" WHERE "state" = 'dispatching'`;

const limitsAt = (at: number): [askedBefore: Date, waitingBefore: Date] => [
  new Date(at - DISPATCH_GIVE_UP_MS),
  new Date(at - DISPATCH_WAIT_MS),
];

// On the partial index `parcel_unconfirmed`.
const UNCONFIRMED_SQL = `SELECT due."id"::text AS "id", due."businessId"::text AS "businessId"
  FROM (SELECT "id", "businessId", "lookupAt",
    row_number() OVER (PARTITION BY "carrierAccountId" ORDER BY "lookupAt" NULLS FIRST, "id") AS "turnOfAccount"
  FROM "parcel"
  WHERE ${parcelUnconfirmedSql('"parcel"')}
    AND "stateAt" > $1
    AND ("lookupAt" IS NULL OR "lookupAt" < $2)
    AND NOT ${parcelSettledAsNoneSql('"parcel"', { answeredSince: '$3', settledAfterMs: '$4' })}) due
  ORDER BY due."turnOfAccount", due."lookupAt" NULLS FIRST, due."id"
  LIMIT $5`;

const OLDEST_SQL = `SELECT min("stateAt") AS "oldest" FROM "parcel" WHERE "state" = 'dispatching'`;

const OLDEST_ACTION_SQL = `SELECT min("createdAt") AS "oldest" FROM "parcel_action" WHERE "status" = 'open'`;

const IN_DOUBT_SQL = `SELECT count(*)::int AS "count",
    min("parcel"."stateAt") FILTER (WHERE ordered."status" <> ALL($1::text[])) AS "oldestAt"
  FROM "parcel" JOIN "cod_order" ordered ON ordered."id" = "parcel"."codOrderId"
  WHERE ${parcelInDoubtSql('"parcel"')} AND ${parcelOfOpenStoreSql('"parcel"')}`;

const NOT_ADOPTED_SQL = `SELECT count(*)::int AS "count" FROM "parcel"
  WHERE ${parcelNotAdoptedSql('"parcel"')} AND ${parcelOfOpenStoreSql('"parcel"')}`;

/**
 * The reconciler's and the gauges' reads of `parcel` and `parcel_action` across businesses (a `RAW_DATA_ACCESS_FILES` entry): ids, `businessId`, the
 * call count and times only. Every write after it runs in that business's scope.
 */
@Injectable()
export class DispatchScan implements DispatchBacklogSource, DueUnconfirmed, OverdueParcels {
  constructor(private readonly connection: TransactionalConnection) {}

  /** For the platform gauge: a time only, on the partial index `parcel_dispatching`. */
  async oldestDispatchingAt(): Promise<Date | null> {
    const [row] = await this.connection.rawConnection.query<{ oldest: Date | null }[]>(OLDEST_SQL);
    return row?.oldest ?? null;
  }

  /** For the platform gauge: a time only, on the partial index `parcel_action_open`. */
  async oldestOpenActionAt(): Promise<Date | null> {
    const [row] = await this.connection.rawConnection.query<{ oldest: Date | null }[]>(OLDEST_ACTION_SQL);
    return row?.oldest ?? null;
  }

  async parcelsInDoubt(): Promise<{ count: number; oldestAt: Date | null }> {
    const rows = await this.connection.rawConnection.query<{ count: number; oldestAt: Date | null }[]>(IN_DOUBT_SQL, [
      [...FINISHED_ORDER_STATES],
    ]);
    return rows[0] ?? { count: 0, oldestAt: null };
  }

  async parcelsNotAdopted(): Promise<number> {
    const rows = await this.connection.rawConnection.query<{ count: number }[]>(NOT_ADOPTED_SQL);
    return rows[0]?.count ?? 0;
  }

  async parcelsOverdue(): Promise<{ accepted: number; notAccepted: number }> {
    const at = Date.now() - DISPATCH_OVERDUE_MARGIN_MS;
    const rows = await this.connection.rawConnection.query<{ accepted: number; notAccepted: number }[]>(
      COUNT_OVERDUE_SQL,
      [...limitsAt(at), new Date(at)],
    );
    return rows[0] ?? { accepted: 0, notAccepted: 0 };
  }

  overdue({ now, after, limit }: OverdueQuery): Promise<OverdueParcel[]> {
    const { since, id } = after ?? { since: FROM_THE_START.stateAt, id: FROM_THE_START.id };
    return this.connection.rawConnection.query(OVERDUE_SQL, [...limitsAt(now.getTime()), now, since, id, limit]);
  }

  unconfirmedDue(
    query: Parameters<DueUnconfirmed['unconfirmedDue']>[0],
  ): Promise<{ id: string; businessId: BusinessId }[]> {
    const { since, askedBefore, noneAnsweredBefore, settledAfterMs, limit } = query;
    const values = [since, askedBefore, noneAnsweredBefore, settledAfterMs, limit];
    return this.connection.rawConnection.query(UNCONFIRMED_SQL, values);
  }

  /** Oldest first, on the partial index `parcel_dispatching`. */
  stale({ before, limit, after = FROM_THE_START }: StaleParcelQuery): Promise<StaleParcel[]> {
    return this.connection.rawConnection.query<StaleParcel[]>(STALE_SQL, [before, after.stateAt, after.id, limit]);
  }
}

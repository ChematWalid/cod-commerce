import type { ParcelActionKind } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';

/** The open actions of one job that nobody touched for a while. */
export interface StaleActions {
  readonly groupId: string;
  readonly businessId: string;
  readonly kind: ParcelActionKind;
  readonly attempts: number;
  readonly createdAt: Date;
  readonly nextAttemptAt: Date | null;
}

/** Which jobs: asked, and past their next attempt, since `before`. */
export interface StaleActionsQuery {
  readonly before: Date;
  readonly limit: number;
  readonly after?: { readonly createdAt: Date; readonly groupId: string } | undefined;
}

const FROM_THE_START = { createdAt: new Date(0), groupId: '0' };

// The open actions of a job are written together, so `max` only picks the value they share.
const STALE_SQL = `SELECT "groupId"::text AS "groupId", "businessId"::text AS "businessId", "kind", "createdAt",
    max("attempts") AS "attempts", max("nextAttemptAt") AS "nextAttemptAt"
  FROM "parcel_action"
  WHERE "status" = 'open' AND "createdAt" < $1 AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" < $1)
    AND ("createdAt", "groupId") > ($2, $3::bigint)
  GROUP BY "createdAt", "groupId", "businessId", "kind"
  ORDER BY "createdAt", "parcel_action"."groupId"
  LIMIT $4`;

const SETTLED_SQL = `SELECT "id"::text AS "id", "businessId"::text AS "businessId" FROM "parcel_action"
  WHERE "status" <> 'open' AND "settledAt" < $1 LIMIT $2`;

/**
 * The reconciler's and the purge's reads of `parcel_action` across businesses (a `RAW_DATA_ACCESS_FILES` entry): ids, the kind, the run
 * count and times only. Every write after it runs in that business's scope.
 */
@Injectable()
export class ParcelActionScan {
  constructor(private readonly connection: TransactionalConnection) {}

  /** Oldest first, one row per job, on the partial index `parcel_action_open`. */
  stale({ before, limit, after = FROM_THE_START }: StaleActionsQuery): Promise<StaleActions[]> {
    const parameters = [before, after.createdAt, after.groupId, limit];
    return this.connection.rawConnection.query<StaleActions[]>(STALE_SQL, parameters);
  }

  /**
   * Some that ended before `before`, in no order.
   * shortcut: reads the whole table once a day, a month of requests; index `settledAt` when it passes ~1 million rows.
   */
  settledBefore(before: Date, limit: number): Promise<{ readonly id: string; readonly businessId: string }[]> {
    return this.connection.rawConnection.query(SETTLED_SQL, [before, limit]);
  }
}

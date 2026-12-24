import { Injectable } from '@nestjs/common';
import type { FinishedLabelJob, FinishedLabelJobs } from '../../domain/ports/label-expiry.port';
import { TransactionalConnection } from '@vendure/core';

/** An open label job nobody touched for a while. */
export interface StaleLabelJob {
  readonly id: string;
  readonly businessId: string;
  readonly status: 'queued' | 'running';
  readonly updatedAt: Date;
}

export interface StaleLabelJobsQuery {
  readonly queuedBefore: Date;
  readonly runningBefore: Date;
  readonly limit: number;
  readonly after?: { readonly updatedAt: Date; readonly id: string } | undefined;
}

const FROM_THE_START = { updatedAt: new Date(0), id: '0' };

const STALE_SQL = `SELECT "id"::text AS "id", "businessId"::text AS "businessId", "status", "updatedAt"
  FROM "parcel_label_job"
  WHERE "status" IN ('queued', 'running') AND "updatedAt" <= (CASE "status" WHEN 'queued' THEN $1 ELSE $2 END)::timestamptz
    AND ("updatedAt", "id") > ($3, $4::bigint)
  ORDER BY "updatedAt", "parcel_label_job"."id"
  LIMIT $5`;

const FINISHED_SQL = `SELECT "id"::text AS "id", "businessId"::text AS "businessId", "updatedAt"
  FROM "parcel_label_job"
  WHERE "status" IN ('done', 'failed') AND "updatedAt" < $1 AND ("updatedAt", "id") > ($2, $3::bigint)
  ORDER BY "updatedAt", "parcel_label_job"."id"
  LIMIT $4`;

/**
 * The reconciler's and the expiry's reads of `parcel_label_job` across businesses (a `RAW_DATA_ACCESS_FILES` entry): ids, the status and
 * the time only. Every write after it runs in that business's scope.
 */
@Injectable()
export class LabelJobScan {
  constructor(private readonly connection: TransactionalConnection) {}

  /** Oldest first, on the partial index `parcel_label_job_open`. */
  stale({ queuedBefore, runningBefore, limit, after = FROM_THE_START }: StaleLabelJobsQuery): Promise<StaleLabelJob[]> {
    const parameters = [queuedBefore, runningBefore, after.updatedAt, after.id, limit];
    return this.connection.rawConnection.query<StaleLabelJob[]>(STALE_SQL, parameters);
  }

  /**
   * Oldest first.
   * shortcut: reads the whole table, a week of jobs once a day; index the finished ones when it passes ~1 million rows.
   */
  finished(query: Parameters<FinishedLabelJobs['finishedBefore']>[0]): Promise<FinishedLabelJob[]> {
    const { before, limit, after = FROM_THE_START } = query;
    const parameters = [before, after.updatedAt, after.id, limit];
    return this.connection.rawConnection.query<FinishedLabelJob[]>(FINISHED_SQL, parameters);
  }
}

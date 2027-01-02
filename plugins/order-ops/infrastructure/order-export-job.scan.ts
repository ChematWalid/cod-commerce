import type { ImportsExportsJobRowScope } from '@cod/plugin-catalog-import';
import { type ImportFormat, isSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';

/** A row the reconciler looks at, oldest `updatedAt` first. */
export interface DueExportRow {
  readonly id: string;
  readonly businessId: string;
  readonly storeId: string;
  readonly status: string;
  readonly format: ImportFormat;
  readonly updatedAt: Date;
}

/** Which rows are due: `queued` ones untouched since `requeueBefore`, `running` ones since `failBefore`. */
export interface DueExportQuery {
  readonly limit: number;
  readonly requeueBefore: Date;
  readonly failBefore: Date;
  readonly after?: { readonly updatedAt: Date; readonly id: string };
}

const BEFORE_EVERYTHING = { updatedAt: new Date(0), id: '0' };

/**
 * The platform's reads of `order_export_job` across businesses (copy of catalog-import's `PostgresJobScan`, D2212):
 * the worker loads a row by id before it knows the scope, the reconciler finds lost rows. It crosses businesses on
 * purpose and so is one of the files allowed raw data access: it selects ids, scope, status, format, actor and times only,
 * never the stored request, and every write that follows goes through `OrderExportJobStore` under the row's scope.
 */
@Injectable()
export class OrderExportJobScan {
  constructor(private readonly connection: TransactionalConnection) {}

  /** The row's scope, status and actor, or undefined for no such row or a malformed id. */
  async rowScopeOf(id: string): Promise<ImportsExportsJobRowScope | undefined> {
    if (!isSnowflake(id)) return undefined;
    const rows = await this.connection.rawConnection.query<ImportsExportsJobRowScope[]>(
      `SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId", "status", "actorAdministratorId"
         FROM "order_export_job" WHERE "id" = $1::bigint`,
      [id],
    );
    return rows[0];
  }

  /** Due rows of every business, oldest first, at most `query.limit`, after `query.after`. */
  async dueJobs(query: DueExportQuery): Promise<readonly DueExportRow[]> {
    const cursor = query.after ?? BEFORE_EVERYTHING;
    return this.connection.rawConnection.query<DueExportRow[]>(
      `SELECT "id"::text AS "id", "businessId"::text AS "businessId", "storeId"::text AS "storeId", "status",
              "format", "updatedAt"
         FROM "order_export_job"
        WHERE (("status" = 'queued' AND "updatedAt" <= $1) OR ("status" = 'running' AND "updatedAt" <= $2))
          AND ("updatedAt", "id") > ($3, $4::bigint)
        ORDER BY "updatedAt", "id"
        LIMIT $5`,
      [query.requeueBefore, query.failBefore, cursor.updatedAt, cursor.id, query.limit],
    );
  }
}

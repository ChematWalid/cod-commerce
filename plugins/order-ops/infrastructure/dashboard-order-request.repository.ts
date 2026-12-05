import {
  requestContextOf,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { ClaimedRequest, DashboardOrderRequestStore } from '../domain/ports/dashboard-order-request.port';
import { DashboardOrderRequestEntity } from './dashboard-order-request.entity';

/**
 * The one raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry), bound to the scope's business: the claim.
 * `TenantRepository.insert` cannot say `ON CONFLICT`, and a plain insert losing the race would abort the caller's
 * transaction, which the placer has joined (D4300). A concurrent claim of the same key waits here for the first to
 * commit or roll back.
 */
const CLAIM_SQL =
  'INSERT INTO "dashboard_order_request" ("id", "businessId", "key", "bodyHash") VALUES ($1, $2, $3, $4) ' +
  'ON CONFLICT ("businessId", "key") DO NOTHING RETURNING "id"';

/** {@link DashboardOrderRequestStore} on Postgres: the claim raw, the reads and the fill through TenantRepository. */
@Injectable()
export class PgDashboardOrderRequests implements DashboardOrderRequestStore {
  private readonly requests: TenantRepository<DashboardOrderRequestEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.requests = repositories.for(DashboardOrderRequestEntity);
  }

  async claim(scope: TenantScope, key: string, bodyHash: string): Promise<boolean> {
    // Outside a request context the statement would autocommit apart from the placement's transaction.
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('An idempotency claim needs the request transaction');
    const rows = await this.connection
      .getRepository(ctx, DashboardOrderRequestEntity)
      .query<unknown[]>(CLAIM_SQL, [this.ids.next(), scope.businessId, key, bodyHash]);
    return rows.length > 0;
  }

  async find(scope: TenantScope, key: string): Promise<ClaimedRequest | null> {
    const row = await this.requests.findOne(scope, { key });
    return row === null ? null : { bodyHash: row.bodyHash, codOrderId: row.codOrderId };
  }

  async fill(scope: TenantScope, key: string, codOrderId: string): Promise<void> {
    await this.requests.update(scope, { key }, { codOrderId });
  }
}

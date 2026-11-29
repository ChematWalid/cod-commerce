import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import {
  ABANDONED_STATUS,
  type AbandonedCapture,
  type AbandonedStatus,
  type AbandonedUpserted,
} from '../domain/abandoned-checkout';
import type { IntakeScope } from '../domain/intake';
import type { AbandonedCheckoutWriter } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { AbandonedCheckoutEntity } from './abandoned-checkout.entity';
import { toRequestContext } from './request-context';

/**
 * The one raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry): the upsert, bound to the scope's business and
 * store. `TenantRepository.insert` cannot say `ON CONFLICT`, and two sends of one form racing a find-then-insert would
 * hit the unique index. The update runs only on an `abandoned` row, so a converted row is never reopened (D3422).
 */
const UPSERT_SQL =
  'INSERT INTO "abandoned_checkout" ("id", "businessId", "storeId", "deviceId", "phoneE164", "customerName", ' +
  '"wilayaCode", "communeOns", "address", "stopdesk", "items", "fbp", "status", "createdAt", "updatedAt") ' +
  'VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) ' +
  'ON CONFLICT ("businessId", "storeId", "deviceId", "phoneE164") DO UPDATE SET ' +
  '"customerName" = EXCLUDED."customerName", "wilayaCode" = EXCLUDED."wilayaCode", ' +
  '"communeOns" = EXCLUDED."communeOns", "address" = EXCLUDED."address", "stopdesk" = EXCLUDED."stopdesk", ' +
  '"items" = EXCLUDED."items", "fbp" = EXCLUDED."fbp", "updatedAt" = EXCLUDED."updatedAt" ' +
  'WHERE "abandoned_checkout"."status" = $13 ' +
  'RETURNING "id"::text AS "id", "status"';

interface UpsertedRaw {
  readonly id: string;
  readonly status: AbandonedStatus;
}

/** {@link AbandonedCheckoutWriter} as one Postgres upsert; a converted row is read back through `TenantRepository`. */
@Injectable()
export class PgAbandonedCheckoutWriter implements AbandonedCheckoutWriter {
  private readonly rows: TenantRepository<AbandonedCheckoutEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(AbandonedCheckoutEntity);
  }

  async upsert(
    ctx: OperationContext,
    scope: IntakeScope,
    capture: AbandonedCapture,
    at: Date,
  ): Promise<AbandonedUpserted> {
    const written = await this.connection
      .getRepository(toRequestContext(ctx), AbandonedCheckoutEntity)
      .query<UpsertedRaw[]>(UPSERT_SQL, [
        this.ids.next(),
        scope.businessId,
        scope.storeId,
        capture.deviceId,
        capture.phoneE164,
        capture.customerName,
        capture.wilayaCode,
        capture.communeOns,
        capture.address,
        capture.stopdesk,
        JSON.stringify(capture.items),
        capture.fbp,
        ABANDONED_STATUS,
        at,
      ]);
    const [row] = written;
    return row === undefined ? this.standing(ctx, scope, capture) : { id: row.id, status: row.status };
  }

  /** The row the upsert left alone: the converted one of the same device and phone. */
  private async standing(
    ctx: OperationContext,
    scope: IntakeScope,
    capture: AbandonedCapture,
  ): Promise<AbandonedUpserted> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), scope.businessId);
    const where = { storeId: scope.storeId, deviceId: capture.deviceId, phoneE164: capture.phoneE164 };
    const row = await this.rows.findOne(tenant, where);
    if (row === null) throw new Error('An abandoned checkout upsert wrote no row and none stands');
    return { id: row.id, status: row.status };
  }
}

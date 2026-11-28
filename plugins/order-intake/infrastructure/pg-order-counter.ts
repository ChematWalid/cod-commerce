import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { OrderCounterEntity } from './order-counter.entity';
import { toRequestContext } from './request-context';

/**
 * The one raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry): the counter upsert, bound to the scope's
 * business and store. `TenantRepository.insert` cannot say `ON CONFLICT`, and a plain insert that loses the race for a
 * store's first order would abort the intake transaction; one statement takes only the counter row's lock (D3405).
 */
const BUMP_COUNTER_SQL =
  'INSERT INTO "order_counter" ("id", "businessId", "storeId", "status", "count") VALUES ($1, $2, $3, $4, 1) ' +
  'ON CONFLICT ("businessId", "storeId", "status") DO UPDATE SET "count" = "order_counter"."count" + 1';

/** The per-store status counts of the read model (D3432), bumped in the intake transaction. */
@Injectable()
export class PgOrderCounter {
  constructor(
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  async bump(ctx: OperationContext, scope: IntakeScope, status: CodOrderStatus): Promise<void> {
    await this.connection
      .getRepository(toRequestContext(ctx), OrderCounterEntity)
      .query(BUMP_COUNTER_SQL, [this.ids.next(), scope.businessId, scope.storeId, status]);
  }
}

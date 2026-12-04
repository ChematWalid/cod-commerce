import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { OrderCounterEntity } from './order-counter.entity';
import { toRequestContext } from './request-context';

/**
 * The raw statements of this file (a `RAW_DATA_ACCESS_FILES` entry), each bound to the scope's business and store.
 * The counter upsert: `TenantRepository.insert` cannot say `ON CONFLICT`, and a plain insert that loses the race for a
 * store's first order would abort the intake transaction; one statement takes only the counter row's lock (D3405).
 */
const BUMP_COUNTER_SQL =
  'INSERT INTO "order_counter" ("id", "businessId", "storeId", "status", "count") VALUES ($1, $2, $3, $4, 1) ' +
  'ON CONFLICT ("businessId", "storeId", "status") DO UPDATE SET "count" = "order_counter"."count" + 1';

/** The decrement of a move: never below zero, and nothing when the store never counted the status. */
const DROP_COUNTER_SQL =
  'UPDATE "order_counter" SET "count" = "count" - 1 ' +
  'WHERE "businessId" = $1 AND "storeId" = $2 AND "status" = $3 AND "count" > 0';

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

  /**
   * Moves one order of the store from `from` to `to` (D4100). The two counter rows are locked in status order, so two
   * opposite moves of one store wait on each other instead of deadlocking.
   */
  async move(ctx: OperationContext, scope: IntakeScope, from: CodOrderStatus, to: CodOrderStatus): Promise<void> {
    const steps = [
      { status: from, run: () => this.drop(ctx, scope, from) },
      { status: to, run: () => this.bump(ctx, scope, to) },
    ].sort((a, b) => a.status.localeCompare(b.status));
    for (const step of steps) await step.run();
  }

  private async drop(ctx: OperationContext, scope: IntakeScope, status: CodOrderStatus): Promise<void> {
    await this.connection
      .getRepository(toRequestContext(ctx), OrderCounterEntity)
      .query(DROP_COUNTER_SQL, [scope.businessId, scope.storeId, status]);
  }
}

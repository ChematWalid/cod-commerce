import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type HeldOrderListQuery, type HoldReviewScope, toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { type FindOptionsWhere, In, LessThan } from 'typeorm';
import { QuoteClaimConflictError } from '../domain/errors';
import type { IntakeScope } from '../domain/intake';
import type { NewIntakeHold } from '../domain/intake-hold-record';
import type { IntakeHoldReader, IntakeHoldStore } from '../domain/ports/intake-hold-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { IntakeHoldRow } from '../domain/rows';
import { isQuoteClaimConflict } from './claim-conflict';
import { IntakeHoldEntity } from './intake-hold.entity';
import { toRequestContext } from './request-context';

/** A hold id as Postgres `bigint` takes it; any other text names no hold (and must not reach the cast). */
const HOLD_ID = /^\d{1,19}$/u;

/** The row as `application/` reads it; `CHK_intake_hold_store` makes the store present, so a missing one is a fault. */
function rowOf(entity: IntakeHoldEntity): IntakeHoldRow {
  const { id, businessId, storeId, quoteHash, deviceId, reasons, reasonParams, device, signals, draft } = entity;
  if (storeId === null) throw new Error(`intake_hold ${id} has no store`);
  const { answer, expiresAt, createdAt } = entity;
  return {
    id,
    businessId,
    storeId,
    quoteHash,
    deviceId,
    reasons,
    reasonParams,
    device,
    signals,
    draft,
    answer,
    expiresAt,
    createdAt,
  };
}

/**
 * {@link IntakeHoldStore} and {@link IntakeHoldReader} over `intake_hold` through `TenantRepository` (ADR 0002). The
 * writer's caller holds the quote-hash lock and has re-checked the claims (D3409); the unique `(businessId, quoteHash)`
 * index is the last guard, and its violation becomes {@link QuoteClaimConflictError} like an order's. The reader adds
 * the caller's stores to the business filter (D4510).
 */
@Injectable()
export class TypeOrmIntakeHoldStore implements IntakeHoldStore, IntakeHoldReader {
  private readonly holds: TenantRepository<IntakeHoldEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.holds = repositories.for(IntakeHoldEntity);
  }

  async insert(ctx: OperationContext, hold: NewIntakeHold): Promise<string> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), toBusinessId(hold.businessId));
    const id = this.ids.next();
    const row = {
      ...hold,
      id,
      reasons: [...hold.reasons],
      signals: [...hold.signals],
      answer: { id, ...hold.answer },
    };
    try {
      await this.holds.insert(tenant, row);
    } catch (error: unknown) {
      if (isQuoteClaimConflict(error)) throw new QuoteClaimConflictError();
      throw error;
    }
    return id;
  }

  async delete(ctx: OperationContext, scope: IntakeScope, holdId: string): Promise<boolean> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), scope.businessId);
    return (await this.holds.delete(tenant, { storeId: scope.storeId, id: holdId })) === 1;
  }

  async list(
    ctx: OperationContext,
    scope: HoldReviewScope,
    query: HeldOrderListQuery,
  ): Promise<readonly IntakeHoldRow[]> {
    if (scope.storeIds.length === 0 || (query.afterId !== undefined && !HOLD_ID.test(query.afterId))) return [];
    const where: FindOptionsWhere<IntakeHoldEntity> = {
      storeId: In([...scope.storeIds]),
      ...(query.afterId === undefined ? {} : { id: LessThan(query.afterId) }),
      ...(query.deviceKey === undefined ? {} : { deviceId: query.deviceKey }),
    };
    // Snowflake ids grow with time, so the id alone is the newest-first keyset.
    const rows = await this.holds.find(this.tenantOf(ctx, scope), { where, order: { id: 'DESC' }, take: query.limit });
    return rows.map(rowOf);
  }

  async find(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<IntakeHoldRow | null> {
    if (scope.storeIds.length === 0 || !HOLD_ID.test(holdId)) return null;
    const row = await this.holds.findOne(this.tenantOf(ctx, scope), { id: holdId, storeId: In([...scope.storeIds]) });
    return row === null ? null : rowOf(row);
  }

  private tenantOf(ctx: OperationContext, scope: HoldReviewScope): RequestTenantScope {
    return new RequestTenantScope(toRequestContext(ctx), scope.businessId);
  }
}

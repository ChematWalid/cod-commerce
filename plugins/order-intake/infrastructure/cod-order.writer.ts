import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import type { NewCodOrder } from '../domain/cod-order-record';
import { QuoteClaimConflictError } from '../domain/errors';
import type { BuyerSnapshot, IntakeClaim, IntakeScope } from '../domain/intake';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { CodOrderEntity } from './cod-order.entity';
import { CodOrderHistoryRepository } from './cod-order-history.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { IntakeHoldEntity } from './intake-hold.entity';
import { PgOrderCounter } from './pg-order-counter';
import { toRequestContext } from './request-context';

/** Postgres' unique-violation code. */
const UNIQUE_VIOLATION = '23505';
/** The column a claim conflict names in the violation's detail (D3409). */
const QUOTE_HASH_COLUMN = '"quoteHash"';

/** The scope of a repository call that joins the transaction `ctx` carries. */
const tenantScopeOf = (ctx: OperationContext, scope: IntakeScope): RequestTenantScope =>
  new RequestTenantScope(toRequestContext(ctx), scope.businessId);

/** A unique violation on a quote hash: a concurrent intake claimed the token first. */
function isClaimConflict(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver = error.driverError as { code?: unknown; detail?: unknown };
  return (
    driver.code === UNIQUE_VIOLATION && typeof driver.detail === 'string' && driver.detail.includes(QUOTE_HASH_COLUMN)
  );
}

/**
 * {@link CodOrderStore} over the read-model tables through `TenantRepository` (ADR 0002): every read and write names
 * the business; reads also name the store. The counter upsert is {@link PgOrderCounter}'s one statement.
 */
@Injectable()
export class TypeOrmCodOrderStore implements CodOrderStore {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;
  private readonly holds: TenantRepository<IntakeHoldEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly history: CodOrderHistoryRepository,
    private readonly counter: PgOrderCounter,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
    this.holds = repositories.for(IntakeHoldEntity);
  }

  async findClaim(ctx: OperationContext, scope: IntakeScope, quoteHash: string): Promise<IntakeClaim | null> {
    const tenant = tenantScopeOf(ctx, scope);
    const order = await this.orders.findOne(tenant, { storeId: scope.storeId, quoteHash });
    if (order !== null) {
      const { id, orderNumber, deviceId, createdAt } = order;
      return { kind: 'order', id, orderNumber, deviceId, createdAt };
    }
    const hold = await this.holds.findOne(tenant, { storeId: scope.storeId, quoteHash });
    if (hold === null) return null;
    return { kind: 'hold', id: hold.id, deviceId: hold.deviceId, createdAt: hold.createdAt, answer: hold.answer };
  }

  async buyerSnapshot(
    ctx: OperationContext,
    scope: IntakeScope,
    phoneE164: string,
    offerIds: readonly string[],
  ): Promise<BuyerSnapshot> {
    // One after the other: inside the intake transaction both run on its single connection.
    const orderCount = await this.history.orderCountOf(ctx, scope, phoneE164);
    const uses = await this.history.perBuyerUses(ctx, scope, offerIds, phoneE164);
    return { orderCount, uses };
  }

  async insertOrder(ctx: OperationContext, { order, items }: NewCodOrder): Promise<string> {
    const tenant = new RequestTenantScope(toRequestContext(ctx), toBusinessId(order.businessId));
    const id = this.ids.next();
    const row = {
      ...order,
      id,
      offerIds: [...order.offerIds],
      signals: [...order.signals],
      appliedOffers: [...order.appliedOffers],
    };
    try {
      await this.orders.insert(tenant, row);
    } catch (error: unknown) {
      if (isClaimConflict(error)) throw new QuoteClaimConflictError();
      throw error;
    }
    for (const item of items) {
      await this.items.insert(tenant, { ...item, id: this.ids.next(), codOrderId: id, offerIds: [...item.offerIds] });
    }
    return id;
  }

  bumpCounter(ctx: OperationContext, scope: IntakeScope, status: CodOrderStatus): Promise<void> {
    return this.counter.bump(ctx, scope, status);
  }
}

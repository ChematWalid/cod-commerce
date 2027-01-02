import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { NewCodOrder } from '../domain/cod-order-record';
import { QuoteClaimConflictError } from '../domain/errors';
import type { BuyerSnapshot, IntakeClaim, IntakeScope } from '../domain/intake';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { CodOrderStatus } from '../domain/rows';
import { isQuoteClaimConflict } from './claim-conflict';
import { CodOrderEntity } from './cod-order.entity';
import { CodOrderHistoryRepository } from './cod-order-history.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { IntakeHoldEntity } from './intake-hold.entity';
import { PgOrderCounter } from './pg-order-counter';
import { toRequestContext } from './request-context';
import { VariantNamesReader } from './vendure/variant-names.reader';

/** The scope of a repository call that joins the transaction `ctx` carries. */
const tenantScopeOf = (ctx: OperationContext, scope: IntakeScope): RequestTenantScope =>
  new RequestTenantScope(toRequestContext(ctx), scope.businessId);

/**
 * {@link CodOrderStore} over the read-model tables through `TenantRepository` (ADR 0002): every read and write names
 * the business; reads also name the store. The counter upsert is {@link PgOrderCounter}'s one statement.
 */
@Injectable()
export class TypeOrmCodOrderStore implements CodOrderStore {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;
  private readonly holds: TenantRepository<IntakeHoldEntity>;

  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    repositories: TenantRepositoryFactory,
    private readonly history: CodOrderHistoryRepository,
    private readonly counter: PgOrderCounter,
    private readonly names: VariantNamesReader,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
    this.holds = repositories.for(IntakeHoldEntity);
  }

  async findClaim(ctx: OperationContext, scope: IntakeScope, quoteHash: string | null): Promise<IntakeClaim | null> {
    // A null hash claims nothing (D4108); passed to `findOne` it would drop the condition and match any order.
    if (quoteHash === null) return null;
    const tenant = tenantScopeOf(ctx, scope);
    const order = await this.orders.findOne(tenant, { storeId: scope.storeId, quoteHash });
    if (order !== null) {
      const { id, orderNumber, deviceId, createdAt } = order;
      return { kind: 'order', id, orderNumber, deviceId, createdAt };
    }
    const hold = await this.holds.findOne(tenant, { storeId: scope.storeId, quoteHash });
    if (hold === null) return null;
    const { id, deviceId, reasons, createdAt, answer } = hold;
    return { kind: 'hold', id, deviceId, reasons, createdAt, answer };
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
      riskReasons: order.riskReasons === null ? null : [...order.riskReasons],
    };
    try {
      await this.orders.insert(tenant, row);
    } catch (error: unknown) {
      if (isQuoteClaimConflict(error)) throw new QuoteClaimConflictError();
      throw error;
    }
    const nameOf = await this.names.of(
      toRequestContext(ctx),
      items.map(({ variantId }) => variantId),
    );
    for (const item of items) {
      await this.items.insert(tenant, {
        ...item,
        variantName: nameOf(item.variantId),
        codOrderId: id,
        offerIds: [...item.offerIds],
      });
    }
    return id;
  }

  bumpCounter(ctx: OperationContext, scope: IntakeScope, status: CodOrderStatus): Promise<void> {
    return this.counter.bump(ctx, scope, status);
  }
}

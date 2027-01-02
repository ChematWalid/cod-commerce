import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type FindOptionsWhere, Not } from 'typeorm';
import { perBuyerUsesOf } from '../domain/buyer-usage';
import { CANCELLED_COD_ORDER_STATUS } from '../domain/constants';
import type { BuyerHistoryPort, BuyerStoreScope } from '../domain/ports/buyer-history.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { BUYER_PLACED } from './buyer-placed';
import { CodOrderEntity } from './cod-order.entity';
import { toRequestContext } from './request-context';

/** The scope of a repository call that joins the transaction `ctx` carries. */
const requestScope = (ctx: OperationContext, scope: TenantScope): TenantScope =>
  new RequestTenantScope(toRequestContext(ctx), scope.businessId);

/** The buyer's non-cancelled orders in the store; `TenantRepository` adds the business itself (ADR 0002). */
const buyerOrders = (scope: BuyerStoreScope, phoneE164: string): FindOptionsWhere<CodOrderEntity> => ({
  ...BUYER_PLACED,
  storeId: scope.storeId,
  phoneE164,
  status: Not(CANCELLED_COD_ORDER_STATUS),
});

/**
 * {@link BuyerHistoryPort} over the `cod_order` read model through `TenantRepository` (ADR 0002, D3416): every read
 * names the business, the store and the phone, so another store's or business's orders never count.
 */
@Injectable()
export class CodOrderHistoryRepository implements BuyerHistoryPort {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  orderCountOf(ctx: OperationContext, scope: BuyerStoreScope, phoneE164: string): Promise<number> {
    return this.orders.count(requestScope(ctx, scope), buyerOrders(scope, phoneE164));
  }

  async perBuyerUses(
    ctx: OperationContext,
    scope: BuyerStoreScope,
    offerIds: readonly string[],
    phoneE164: string,
  ): Promise<ReadonlyMap<string, number>> {
    if (offerIds.length === 0) return new Map();
    const rows = await this.orders.find(requestScope(ctx, scope), {
      select: { id: true, appliedOffers: true },
      where: buyerOrders(scope, phoneE164),
    });
    return perBuyerUsesOf(
      rows.map((row) => row.appliedOffers),
      offerIds,
    );
  }
}

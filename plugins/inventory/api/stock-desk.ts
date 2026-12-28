import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import { lockConflictCodeOf, type PermissionKey, type StockItemView, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import { StockItemViews } from '../application/stock-item-views';
import { ShipmentOpenError, StockConflictError } from '../domain/errors';
import type { StockCaller } from '../domain/ports/stock-desk.port';
import { INVENTORY_KEYS as K } from './permissions';
import { VisibleOrders } from './visible-orders';

interface GuardedFields {
  readonly price?: unknown;
  readonly lowQuantity?: unknown;
}

const NO_RELATIONS: never[] = [];

const holds = (ctx: RequestContext, key: PermissionKey): boolean =>
  ctx.userHasPermissions([vendurePermissionName(key) as unknown as Permission]);

@Injectable()
export class StockDesk {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly administrators: AdministratorService,
    private readonly views: StockItemViews,
    private readonly orders: VisibleOrders,
  ) {}

  assertMaySet(ctx: RequestContext, bodies: readonly GuardedFields[]): void {
    const setsPrice = bodies.some(({ price }) => price !== undefined);
    const setsLowLevel = bodies.some(({ lowQuantity }) => lowQuantity !== undefined);
    if (setsPrice && !holds(ctx, K.editPrices)) throw new ForbiddenError();
    if (setsLowLevel && !holds(ctx, K.editLowStock)) throw new ForbiddenError();
  }

  async run<T>(ctx: RequestContext, work: (caller: StockCaller) => Promise<T>): Promise<T> {
    const { businessId, activeStoreId: storeId } = tenantOf(ctx);
    try {
      return await this.transactions.run(ctx, { businessId }, async (txCtx) =>
        work({ scope: new RequestTenantScope(txCtx, businessId), storeId, actorId: await this.actorIdOf(txCtx) }),
      );
    } catch (error: unknown) {
      if (error instanceof ShipmentOpenError) {
        const orderIds = error.shipments.flatMap(({ codOrderId }) => codOrderId ?? []);
        throw error.seenBy(await this.orders.among(ctx, orderIds));
      }
      if (lockConflictCodeOf(error) === undefined) throw error;
      throw new StockConflictError();
    }
  }

  changed(
    ctx: RequestContext,
    work: (caller: StockCaller) => Promise<readonly string[]>,
  ): Promise<readonly StockItemView[]> {
    const sight = { levels: holds(ctx, K.view), prices: holds(ctx, K.viewPrices) };
    return this.run(ctx, async (caller) => this.views.of(caller, await work(caller), sight));
  }

  private async actorIdOf(ctx: RequestContext): Promise<number | null> {
    if (ctx.activeUserId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, NO_RELATIONS);
    return administrator === undefined ? null : (administrator.id as number);
  }
}

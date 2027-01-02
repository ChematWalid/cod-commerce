import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import { lockConflictCodeOf, type PermissionKey, type StockItemView, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import { StockItemViews, type StockSight } from '../application/stock-item-views';
import { StockConflictError, StockItemNotFoundError } from '../domain/errors';
import type { StockCaller } from '../domain/ports/stock-desk.port';
import type { SheetRights } from '../domain/sheet-verdict';
import { INVENTORY_KEYS as K } from './permissions';

interface GuardedFields {
  readonly price?: unknown;
  readonly lowQuantity?: unknown;
  readonly locationId?: unknown;
}

type StockWork = (caller: StockCaller) => Promise<void>;

const NO_RELATIONS: never[] = [];

const holds = (ctx: RequestContext, key: PermissionKey): boolean =>
  ctx.userHasPermissions([vendurePermissionName(key) as unknown as Permission]);

const sightOf = (ctx: RequestContext): StockSight => ({ levels: holds(ctx, K.view), prices: holds(ctx, K.viewPrices) });

@Injectable()
export class StockDesk {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly administrators: AdministratorService,
    private readonly views: StockItemViews,
  ) {}

  assertMaySet(ctx: RequestContext, bodies: readonly GuardedFields[]): void {
    const setsPrice = bodies.some(({ price }) => price !== undefined);
    const setsLowLevel = bodies.some(({ lowQuantity }) => lowQuantity !== undefined);
    if (setsPrice && !holds(ctx, K.editPrices)) throw new ForbiddenError();
    const namesLocation = bodies.some(({ locationId }) => locationId !== undefined);
    if (namesLocation && !holds(ctx, K.viewLocations)) throw new ForbiddenError();
    if (setsLowLevel && !holds(ctx, K.editLowStock)) throw new ForbiddenError();
  }

  holds(ctx: RequestContext, key: PermissionKey): boolean {
    return holds(ctx, key);
  }

  assertHolds(ctx: RequestContext, key: PermissionKey): void {
    if (!holds(ctx, key)) throw new ForbiddenError();
  }

  seesLevels(ctx: RequestContext): boolean {
    return holds(ctx, K.view);
  }

  sheetRightsOf(ctx: RequestContext): SheetRights {
    return {
      seesPrices: holds(ctx, K.viewPrices),
      editsPrices: holds(ctx, K.editPrices),
      editsLowLevels: holds(ctx, K.editLowStock),
      namesLocations: holds(ctx, K.viewLocations),
    };
  }

  async run<T>(ctx: RequestContext, work: (caller: StockCaller) => Promise<T>): Promise<T> {
    const { businessId, activeStoreId: storeId } = tenantOf(ctx);
    try {
      return await this.transactions.run(ctx, { businessId }, async (txCtx) =>
        work({ scope: new RequestTenantScope(txCtx, businessId), storeId, actorId: await this.actorIdOf(txCtx) }),
      );
    } catch (error: unknown) {
      if (lockConflictCodeOf(error) === undefined) throw error;
      throw new StockConflictError();
    }
  }

  changedAll(ctx: RequestContext, variantIds: readonly string[], work: StockWork): Promise<readonly StockItemView[]> {
    return this.run(ctx, async (caller) => {
      await work(caller);
      return this.views.of(caller, variantIds, sightOf(ctx));
    });
  }

  changed(ctx: RequestContext, itemId: string, work: StockWork): Promise<StockItemView> {
    return this.run(ctx, async (caller) => {
      await work(caller);
      const item = await this.views.ofItem(caller, itemId, sightOf(ctx));
      if (item === undefined) throw new StockItemNotFoundError();
      return item;
    });
  }

  private async actorIdOf(ctx: RequestContext): Promise<number | null> {
    if (ctx.activeUserId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, NO_RELATIONS);
    return administrator === undefined ? null : (administrator.id as number);
  }
}

import { ActionStores, administratorIdOf } from '@cod/plugin-order-ops';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import type { AssignCaller, OrderReach, SummaryReach } from '../application/order-reach';

const EDIT: PermissionKey = 'orders.edit';
const VIEW_ALL: PermissionKey = 'orders.view-all';

/**
 * {@link OrderReach} over order-ops' action reach (D4401, B1): the stores holding `orders.edit` and `orders.view`, one
 * tenant transaction per call. A caller with no such store also holding `orders.view-all` only ever sees orders
 * assigned to them, so they may assign nothing (R1) and are refused before any read.
 */
@Injectable()
export class OrderOpsOrderReach implements OrderReach<RequestContext> {
  constructor(
    private readonly stores: ActionStores,
    private readonly administrators: AdministratorService,
  ) {}

  /** @throws ForbiddenError when no store holds `orders.edit`, `orders.view` and `orders.view-all`. */
  run<T>(ctx: RequestContext, work: (caller: AssignCaller) => Promise<T>): Promise<T> {
    return this.stores.run(ctx, EDIT, async (caller) => {
      const managed = caller.storeIds.filter((storeId) => caller.assigned?.storeIds.includes(storeId) !== true);
      if (managed.length === 0) throw new ForbiddenError();
      return work({ ...caller, actorId: await administratorIdOf(this.administrators, ctx) });
    });
  }
}

/** {@link SummaryReach} over order-ops' holdings (D4424): the stores where the order list shows every order. */
@Injectable()
export class OrderOpsSummaryReach implements SummaryReach<RequestContext> {
  constructor(private readonly stores: ActionStores) {}

  /** @throws ForbiddenError when the active store does not hold `orders.view-all` and `orders.view`. */
  async storeIdsOf(ctx: RequestContext): Promise<readonly string[]> {
    // Custom permissions extend the enum at runtime only, so the compiler cannot know the name.
    if (!ctx.userHasPermissions([vendurePermissionName(VIEW_ALL) as unknown as Permission])) throw new ForbiddenError();
    const storeIds = (await this.stores.holdings(ctx, [VIEW_ALL])).get(VIEW_ALL) ?? new Set<string>();
    if (storeIds.size === 0) throw new ForbiddenError();
    return [...storeIds];
  }
}

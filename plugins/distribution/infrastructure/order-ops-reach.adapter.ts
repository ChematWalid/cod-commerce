import { ActionStores, administratorIdOf } from '@cod/plugin-order-ops';
import type { PermissionKey } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type RequestContext } from '@vendure/core';
import type { AssignCaller, OrderReach } from '../application/order-reach';

const EDIT: PermissionKey = 'orders.edit';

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

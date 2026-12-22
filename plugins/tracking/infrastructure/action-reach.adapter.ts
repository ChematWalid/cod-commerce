import { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import { ActionStores, administratorIdOf } from '@cod/plugin-order-ops';
import type { PermissionKey } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import type { ActionReach, ReachedOrders } from '../domain/ports/parcel-actions.port';

type Need = Parameters<ActionReach<RequestContext>['run']>[1];

/** The permission each needs on the parcel's store, beside `orders.view` (D5216). */
const PERMISSION_OF: Readonly<Record<Need, PermissionKey>> = {
  undispatch: 'orders.dispatch',
  validate: 'orders.dispatch',
  refresh: 'tracking.view',
  label: 'tracking.update',
  print: 'orders.print-labels',
  read: 'orders.view',
};

/** {@link ActionReach} over the order actions' own reach (D4117). */
@Injectable()
export class ActionReachAdapter implements ActionReach<RequestContext> {
  constructor(
    private readonly stores: ActionStores,
    private readonly orders: CodOrderDispatchReader,
    private readonly administrators: AdministratorService,
  ) {}

  run<T>(ctx: RequestContext, need: Need, work: (reached: ReachedOrders) => Promise<T>): Promise<T> {
    return this.stores.run(ctx, PERMISSION_OF[need], ({ scope, storeIds, assigned }) =>
      work({
        scope,
        of: async (ids) => {
          const places = await this.orders.placesOf(scope, storeIds, ids);
          const mine = places.filter(
            ({ storeId, assigneeId }) =>
              assigned?.storeIds.includes(storeId) !== true || assigneeId === assigned.administratorId,
          );
          return new Set(mine.map(({ id }) => id));
        },
      }),
    );
  }

  async requesterOf(ctx: RequestContext): Promise<string | null> {
    const id = await administratorIdOf(this.administrators, ctx);
    return id === null ? null : String(id);
  }
}

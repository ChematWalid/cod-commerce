import { CodOrderDispatchReader } from '@cod/plugin-order-intake';
import { ActionStores } from '@cod/plugin-order-ops';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';

@Injectable()
export class VisibleOrders {
  constructor(
    private readonly stores: ActionStores,
    private readonly orders: CodOrderDispatchReader,
  ) {}

  async among(ctx: RequestContext, codOrderIds: readonly string[]): Promise<ReadonlySet<string>> {
    try {
      return await this.stores.run(ctx, 'orders.view', async ({ scope, storeIds, assigned }) => {
        const places = await this.orders.placesOf(scope, storeIds, codOrderIds);
        const visible = places.filter(
          ({ storeId, assigneeId }) =>
            assigned?.storeIds.includes(storeId) !== true || assigneeId === assigned.administratorId,
        );
        return new Set(visible.map(({ id }) => id));
      });
    } catch (error: unknown) {
      if (error instanceof ForbiddenError) return new Set();
      throw error;
    }
  }
}

import type { OrderDetail, PermissionKey } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OrderDetailService } from '../../application/detail/order-detail.service';
import { DETAIL_ACTION_PERMISSIONS } from '../../domain/detail/allowed-actions';
import { OrderNotFoundError } from '../../domain/errors';
import { ActionStores } from '../action-stores';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { idOf } from '../request-body';

/**
 * The order detail for both API surfaces (D4308): read as the caller limited to the orders they may list with
 * `orders.view`, with the permissions they hold on the order's store deciding `allowedActions`.
 */
@Injectable()
export class OrderDetails {
  constructor(
    private readonly detail: OrderDetailService,
    private readonly stores: ActionStores,
  ) {}

  /** @throws {OrderNotFoundError} for an id that names no order, another business's order or one out of reach. */
  async detailOf(ctx: RequestContext, id: unknown): Promise<OrderDetail> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const holdings = await this.stores.holdings(ctx, DETAIL_ACTION_PERMISSIONS);
    const held = (storeId: string): ReadonlySet<PermissionKey> =>
      new Set([
        P.view,
        ...DETAIL_ACTION_PERMISSIONS.filter((permission) => holdings.get(permission)?.has(storeId) ?? false),
      ]);
    return this.stores.run(ctx, P.view, (caller) => this.detail.detailOf(caller, orderId, held));
  }
}

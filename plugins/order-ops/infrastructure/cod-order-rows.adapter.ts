import { CodOrderProjector, CodOrderReader } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { OrderMoveConflictError, OrderNotFoundError } from '../domain/errors';
import type {
  ActionOrder,
  ActionOrderReader,
  OrderFlags,
  OrderFlagsPort,
  TwinOrderReader,
} from '../domain/ports/order-actions.port';
import { actionContextOf } from './order-store-channels';

/** The order actions' reads and flag writes on intake's `cod_order` read model (D4100), in the caller's transaction. */
@Injectable()
export class CodOrderRows implements ActionOrderReader, TwinOrderReader, OrderFlagsPort {
  constructor(
    private readonly reader: CodOrderReader,
    private readonly projector: CodOrderProjector,
  ) {}

  find(scope: TenantScope, storeIds: readonly string[], id: string): Promise<ActionOrder | null> {
    return this.reader.findById(scope, storeIds, id);
  }

  twinsOf(scope: TenantScope, storeIds: readonly string[], id: string): Promise<readonly string[]> {
    return this.reader.twinsOf(scope, storeIds, id);
  }

  /**
   * Projects `flags` at the order's current state, so no count moves. A row whose state changed since it was read (a
   * concurrent move) throws, rolling back the caller's transaction rather than writing that state back.
   */
  async set(scope: TenantScope, order: ActionOrder, flags: OrderFlags): Promise<void> {
    const tenant = new RequestTenantScope(actionContextOf(scope), scope.businessId);
    const change = { ...flags, orderId: order.orderId, to: order.status, at: new Date() };
    const outcome = await this.projector.project(tenant, [order.storeId], change);
    if (outcome.kind === 'not-found') throw new OrderNotFoundError();
    // The projector has already written here: only the caller's `TenantTransaction` rollback undoes it.
    if (outcome.statusChanged) throw new OrderMoveConflictError(order.orderId, order.status, order.status);
  }
}

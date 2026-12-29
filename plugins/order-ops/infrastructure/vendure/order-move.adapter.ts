import type { CodOrderState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, isGraphQlErrorResult, OrderService, TransactionalConnection } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { IllegalTransitionError, OrderMoveRefusedError } from '../../domain/errors';
import type { ActionOrder, MoveDetails, OrderMovePort } from '../../domain/ports/order-actions.port';
import { OrderStoreChannels, actionContextOf } from '../order-store-channels';
import { administratorIdOf } from '../settings-activity.adapter';
import { withOrderOpsAction } from './order-ops-action.context';
import { lockOrderRow } from './vendure-order-rows';

const NO_SUCH_MOVE = 'message.cannot-transition-order-from-to';

/** The refusals `onTransitionStart` answers with (`OrderOpsTransitions.refusalOf`); the effects throw theirs. */
const HOOK_REFUSALS: ReadonlySet<string> = new Set([
  C.RESTORE_LINES_CANCELLED,
  C.CANCEL_FULFILMENT_FIRST,
  C.PARCEL_IN_DOUBT,
  C.SHIPMENT_MISSING,
  C.ORDER_MERGE_RESTORE_REFUSED,
  C.EXCHANGE_RESTORE_REFUSED,
]);

/**
 * {@link OrderMovePort} through Vendure's `OrderService.transitionToState` on the order's store channel, so the process
 * hooks (stock, projection, timeline, outbox) run in the caller's transaction, told who acts and what the move records
 * ({@link withOrderOpsAction}). The order-row lock comes first, so a move never interleaves with an edit
 * ({@link lockOrderRow}). A refusal becomes a typed error; a conflict thrown by the hooks passes through.
 */
@Injectable()
export class VendureOrderMoves implements OrderMovePort {
  constructor(
    private readonly orders: OrderService,
    private readonly stores: OrderStoreChannels,
    private readonly administrators: AdministratorService,
    private readonly connection: TransactionalConnection,
  ) {}

  async move(scope: TenantScope, order: ActionOrder, to: CodOrderState, details: MoveDetails): Promise<void> {
    const onStore = await this.stores.onStore(scope, order.storeId);
    await lockOrderRow(this.connection, onStore, order.orderId);
    const actorId = await administratorIdOf(this.administrators, actionContextOf(scope));
    const action = { ...details, orderId: order.orderId, actorKind: 'staff' as const, actorId };
    const result = await withOrderOpsAction(action, () => this.orders.transitionToState(onStore, order.orderId, to));
    if (!isGraphQlErrorResult(result)) return;
    const { transitionError, fromState, toState } = result;
    if (HOOK_REFUSALS.has(transitionError)) throw new OrderMoveRefusedError(transitionError);
    if (transitionError === onStore.translate(NO_SUCH_MOVE, { fromState, toState })) {
      throw new IllegalTransitionError(order.status, to);
    }
    throw new Error(`Order ${order.orderId} could not move from ${fromState} to ${toState}: ${transitionError}`);
  }
}

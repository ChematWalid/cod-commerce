import { type CodOrderState, isLegalTransition, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, isGraphQlErrorResult, OrderService, TransactionalConnection } from '@vendure/core';
import { IllegalTransitionError, OrderMoveRefusedError } from '../../domain/errors';
import { isCodOrderState } from '../../domain/order-moves';
import type { ActionOrder, MoveDetails, OrderMovePort } from '../../domain/ports/order-actions.port';
import { OrderStoreChannels, actionContextOf } from '../order-store-channels';
import { administratorIdOf } from '../settings-activity.adapter';
import { currentMoveRefusal, withOrderOpsAction } from './order-ops-action.context';
import { lockOrderRow } from './vendure-order-rows';

const isMoveOfOurs = (from: string, to: CodOrderState): boolean => isCodOrderState(from) && isLegalTransition(from, to);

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
    const { result, refusal } = await withOrderOpsAction(action, async () => ({
      result: await this.orders.transitionToState(onStore, order.orderId, to),
      refusal: currentMoveRefusal(),
    }));
    if (!isGraphQlErrorResult(result)) return;
    const { transitionError, fromState } = result;
    if (!isMoveOfOurs(fromState, to)) throw new IllegalTransitionError(order.status, to);
    if (refusal !== undefined) throw new OrderMoveRefusedError(refusal);
    throw new Error(`Order ${order.orderId} could not move from ${fromState} to ${to}: ${transitionError}`);
  }
}

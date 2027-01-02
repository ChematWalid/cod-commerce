import {
  type BlockCancelPolicy,
  cancelOneOrderRequestSchema,
  type CancelOrderRequest,
  type PermissionKey,
  scheduleOrderRequestSchema,
  setOrderStatusRequestSchema,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionCaller, type ActionReachPort } from '../application/action-caller';
import { type CancelNeverSentRequest, CancelNeverSentService } from '../application/cancel-never-sent.service';
import type { OrderCanceller } from '../application/order-canceller';
import { type OrderActionResult, OrderActionsService } from '../application/order-actions.service';
import { BLOCK_CANCEL } from '../domain/cancel-policy';
import { OrderNotFoundError } from '../domain/errors';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../domain/ports/order-signals.port';
import { secondsSince } from '../application/signals/observe';
import { ActionStores } from './action-stores';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { idOf, parseInput } from './request-body';

type Work<T = OrderActionResult> = (caller: ActionCaller, id: string) => Promise<T>;

/** A set-status naming an API status runs that status's action, under that action's permission. */
interface RoutedStatus {
  readonly permission: PermissionKey;
  readonly work: (service: OrderActionsService, caller: ActionCaller, id: string) => Promise<OrderActionResult>;
}

const ROUTED_STATUSES: Readonly<Record<string, RoutedStatus>> = {
  confirmed: { permission: P.confirm, work: (service, caller, id) => service.confirm(caller, id) },
  canceled: { permission: P.cancel, work: (service, caller, id) => service.cancel(caller, id, {}) },
};

/**
 * One path per order action for both API surfaces (pattern of `SettingsActions`): parse with the shared schema, find
 * the stores on which the session holds the action's permission (roles are per store set), and run the use case in
 * one tenant transaction with its activity row. An order outside those stores is not found, whoever owns it.
 */
@Injectable()
export class OrderActions implements OrderCanceller<RequestContext> {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly service: OrderActionsService,
    private readonly stores: ActionStores,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'actionEnded'>,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    private readonly neverSent: CancelNeverSentService,
  ) {}

  confirm(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.confirm, id, (caller, orderId) => this.service.confirm(caller, orderId));
  }

  cancel(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const { neverSentParcelIds, ...input } = parseInput(cancelOneOrderRequestSchema, body ?? {});
    if (neverSentParcelIds !== undefined) return this.cancelNeverSent(ctx, id, { ...input, neverSentParcelIds });
    return this.run(ctx, P.cancel, id, (caller, orderId) => this.service.cancel(caller, orderId, input));
  }

  private async cancelNeverSent(
    ctx: RequestContext,
    id: unknown,
    request: CancelNeverSentRequest,
  ): Promise<OrderActionResult> {
    const answerable = (await this.stores.holdings(ctx, [P.settleDoubt])).get(P.settleDoubt) ?? new Set();
    const { result, reportSettled } = await this.run(ctx, P.cancel, id, (caller, orderId) =>
      this.neverSent.cancel(caller, orderId, request, answerable),
    );
    reportSettled();
    return result;
  }

  /** A customer block's cancel (D4705): the staff reason policy, noted "customer blocked", in the cancel reach. */
  async cancelForBlock(ctx: RequestContext, id: string, request: CancelOrderRequest): Promise<void> {
    await this.run(ctx, P.cancel, id, (caller, orderId) => this.service.cancel(caller, orderId, request, BLOCK_CANCEL));
  }

  blockCancelPolicy(ctx: RequestContext): Promise<BlockCancelPolicy> {
    return this.stores.inBusiness(ctx, (scope) => this.service.blockCancelPolicy(scope));
  }

  checkBlockCancel(ctx: RequestContext, request: CancelOrderRequest): Promise<void> {
    return this.stores.inBusiness(ctx, (scope) => this.service.checkBlockCancel(scope, request));
  }

  /** The stores where the caller cancels every order; an assigned-only store (no `orders.view-all`) is left out. */
  async cancelStoresOf(ctx: RequestContext): Promise<readonly string[]> {
    const reach = await this.reach.reachOf(ctx, P.cancel);
    const assigned = reach?.assigned?.storeIds ?? [];
    return (reach?.storeIds ?? []).filter((storeId) => !assigned.includes(storeId));
  }

  schedule(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const input = parseInput(scheduleOrderRequestSchema, body);
    return this.run(ctx, P.schedule, id, (caller, orderId) => this.service.schedule(caller, orderId, input));
  }

  /** `pending`, `confirmed` and `canceled` run their own action; any other text names a custom order status. */
  setStatus(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const { status } = parseInput(setOrderStatusRequestSchema, body);
    if (status === 'pending') return this.toPending(ctx, id);
    const routed = Object.hasOwn(ROUTED_STATUSES, status) ? ROUTED_STATUSES[status] : undefined;
    if (routed !== undefined) {
      return this.run(ctx, routed.permission, id, (caller, orderId) => routed.work(this.service, caller, orderId));
    }
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.setCustomStatus(caller, orderId, status));
  }

  /** `pending` restores a cancelled order (`orders.cancel`) and unschedules a scheduled one (`orders.schedule`, D4118). */
  private async toPending(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    const state = await this.run(ctx, P.view, id, (caller, orderId) => this.service.statusOf(caller, orderId));
    if (state === 'Scheduled') {
      return this.run(ctx, P.schedule, id, (caller, orderId) => this.service.unschedule(caller, orderId));
    }
    return this.run(ctx, P.cancel, id, (caller, orderId) => this.service.restore(caller, orderId));
  }

  markSpam(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.markSpam(caller, orderId));
  }

  unmarkSpam(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.unmarkSpam, id, (caller, orderId) => this.service.unmarkSpam(caller, orderId));
  }

  trustDevice(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.trustDevice(caller, orderId));
  }

  /**
   * Times the action by its permission key (a closed set), refusals included.
   *
   * @throws ForbiddenError when the session holds `permission` on none of the caller's stores.
   */
  private async run<T>(ctx: RequestContext, permission: PermissionKey, id: unknown, work: Work<T>): Promise<T> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const started = performance.now();
    try {
      const result = await this.stores.run(ctx, permission, (caller) => work(caller, orderId));
      this.signals.actionEnded(permission, true, secondsSince(started));
      return result;
    } catch (error: unknown) {
      this.signals.actionEnded(permission, false, secondsSince(started));
      throw error;
    }
  }
}

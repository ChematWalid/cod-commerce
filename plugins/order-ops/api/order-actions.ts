import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import {
  cancelOrderRequestSchema,
  type PermissionKey,
  scheduleOrderRequestSchema,
  setOrderStatusRequestSchema,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { type ActionCaller, type OrderActionResult, OrderActionsService } from '../application/order-actions.service';
import { OrderNotFoundError } from '../domain/errors';
import { ActionStores } from './action-stores';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { idOf, parseInput } from './request-body';

type Work = (caller: ActionCaller, id: string) => Promise<OrderActionResult>;

/** A set-status naming an API status runs that status's action, under that action's permission. */
interface RoutedStatus {
  readonly permission: PermissionKey;
  readonly work: (service: OrderActionsService) => Work;
}

const ROUTED_STATUSES: Readonly<Record<string, RoutedStatus>> = {
  pending: { permission: P.cancel, work: (service) => (caller, id) => service.restore(caller, id) },
  confirmed: { permission: P.confirm, work: (service) => (caller, id) => service.confirm(caller, id) },
  canceled: { permission: P.cancel, work: (service) => (caller, id) => service.cancel(caller, id, {}) },
};

/**
 * One path per order action for both API surfaces (pattern of `SettingsActions`): parse with the shared schema, find
 * the stores on which the session holds the action's permission (roles are per store set), and run the use case in
 * one tenant transaction with its activity row. An order outside those stores is not found, whoever owns it.
 */
@Injectable()
export class OrderActions {
  constructor(
    private readonly service: OrderActionsService,
    private readonly stores: ActionStores,
    private readonly transactions: TenantTransaction,
  ) {}

  confirm(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.confirm, id, (caller, orderId) => this.service.confirm(caller, orderId));
  }

  cancel(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const input = parseInput(cancelOrderRequestSchema, body ?? {});
    return this.run(ctx, P.cancel, id, (caller, orderId) => this.service.cancel(caller, orderId, input));
  }

  schedule(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const input = parseInput(scheduleOrderRequestSchema, body);
    return this.run(ctx, P.schedule, id, (caller, orderId) => this.service.schedule(caller, orderId, input));
  }

  /** `pending`, `confirmed` and `canceled` run their own action; any other text names a custom order status. */
  setStatus(ctx: RequestContext, id: unknown, body: unknown): Promise<OrderActionResult> {
    const { status } = parseInput(setOrderStatusRequestSchema, body);
    const routed = Object.hasOwn(ROUTED_STATUSES, status) ? ROUTED_STATUSES[status] : undefined;
    if (routed !== undefined) return this.run(ctx, routed.permission, id, routed.work(this.service));
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.setCustomStatus(caller, orderId, status));
  }

  markSpam(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.markSpam(caller, orderId));
  }

  trustDevice(ctx: RequestContext, id: unknown): Promise<OrderActionResult> {
    return this.run(ctx, P.edit, id, (caller, orderId) => this.service.trustDevice(caller, orderId));
  }

  /** @throws ForbiddenError when the session holds `permission` on none of the caller's stores. */
  private async run(
    ctx: RequestContext,
    permission: PermissionKey,
    id: unknown,
    work: Work,
  ): Promise<OrderActionResult> {
    const orderId = idOf(id, () => new OrderNotFoundError());
    const storeIds = await this.stores.holding(ctx, permission);
    if (storeIds.length === 0) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) =>
      work({ scope: new RequestTenantScope(txCtx, businessId), storeIds }, orderId),
    );
  }
}

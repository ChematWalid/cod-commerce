import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import { lockConflictCodeOf, type PermissionKey, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import {
  ACTION_REACH,
  type ActionCaller,
  type ActionReach,
  type ActionReachPort,
  joinedReachOf,
} from '../application/action-caller';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { OrderMoveRefusedError } from '../domain/errors';
import { ORDER_OPS_SIGNALS, type OrderMoveSignals } from '../domain/ports/order-signals.port';

export type StoresHolding = (permission: PermissionKey) => readonly string[];

/** Runs an order action within the orders it may reach ({@link ActionReachPort}, D3446/D4117). */
@Injectable()
export class ActionStores {
  constructor(
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    private readonly transactions: TenantTransaction,
    @Inject(ORDER_OPS_SIGNALS) private readonly signals: Pick<OrderMoveSignals, 'dbConflicted'>,
  ) {}

  /**
   * Runs `work` in one tenant transaction as the caller limited to the orders they may list on the stores holding
   * `permission`.
   *
   * @throws ForbiddenError when no store holds both `permission` and `orders.view`.
   * @throws {OrderMoveRefusedError} `MOVE_CONFLICT` when Postgres rolled it back on a lock conflict: nothing was
   * written, and asking again succeeds once the other transaction ended (D4809, D5118).
   */
  async run<T>(ctx: RequestContext, permission: PermissionKey, work: (caller: ActionCaller) => Promise<T>): Promise<T> {
    return this.runWithin(ctx, await this.reach.reachOf(ctx, permission), work);
  }

  async runWithAny<T>(
    ctx: RequestContext,
    permissions: readonly PermissionKey[],
    work: (caller: ActionCaller, storesHolding: StoresHolding) => Promise<T>,
  ): Promise<T> {
    const reaches = await this.reachesOf(ctx, permissions);
    return this.runWithin(ctx, joinedReachOf([...reaches.values()]), (caller) =>
      work(caller, (permission) => reaches.get(permission)?.storeIds ?? []),
    );
  }

  private async reachesOf(ctx: RequestContext, permissions: readonly PermissionKey[]) {
    const reaches = await Promise.all(permissions.map((permission) => this.reach.reachOf(ctx, permission)));
    return new Map(permissions.map((permission, index) => [permission, reaches[index]]));
  }

  private async runWithin<T>(
    ctx: RequestContext,
    reach: ActionReach | undefined,
    work: (caller: ActionCaller) => Promise<T>,
  ): Promise<T> {
    if (reach === undefined) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    try {
      return await this.transactions.run(ctx, { businessId }, (txCtx) =>
        work({ ...reach, scope: new RequestTenantScope(txCtx, businessId) }),
      );
    } catch (error: unknown) {
      const code = lockConflictCodeOf(error);
      if (code === undefined) throw error;
      this.signals.dbConflicted(code);
      throw new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.MOVE_CONFLICT);
    }
  }

  /** Runs `work` on the business's own settings and reasons: no order is read, so no order reach applies. */
  inBusiness<T>(ctx: RequestContext, work: (scope: TenantScope) => Promise<T>): Promise<T> {
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  }

  /**
   * The stores on which the caller holds each of `permissions` and may list orders (D4117); a permission held nowhere
   * maps to an empty set.
   */
  async holdings(
    ctx: RequestContext,
    permissions: readonly PermissionKey[],
  ): Promise<ReadonlyMap<PermissionKey, ReadonlySet<string>>> {
    const reaches = await this.reachesOf(ctx, permissions);
    return new Map([...reaches].map(([permission, reach]) => [permission, new Set(reach?.storeIds ?? [])]));
  }
}

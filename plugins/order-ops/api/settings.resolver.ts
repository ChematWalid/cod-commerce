import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderSettings } from '@cod/shared';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { CancelReasonView } from '../application/cancel-reasons.service';
import type { CancelReasonRow } from '../domain/ports/cancel-reason-store.port';
import type { CustomStatusRow } from '../domain/ports/custom-status-store.port';
import { withOrderOpsErrors } from './error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { SettingsActions } from './settings-actions';

/** The business's order settings on the Admin API, for the dashboard; the same actions as the REST routes. */
@Resolver()
export class SettingsResolver {
  constructor(private readonly actions: SettingsActions) {}

  /** Every cancel reason with its order count over the caller's stores (orders.view). */
  @Query()
  @requirePermission(P.view)
  cancelReasons(@Ctx() ctx: RequestContext): Promise<CancelReasonView[]> {
    return withOrderOpsErrors(() => this.actions.listReasons(ctx));
  }

  /** Every custom status, both kinds (orders.view). */
  @Query()
  @requirePermission(P.view)
  customStatuses(@Ctx() ctx: RequestContext): Promise<readonly CustomStatusRow[]> {
    return withOrderOpsErrors(() => this.actions.listStatuses(ctx));
  }

  /** The two switches (orders.view). */
  @Query()
  @requirePermission(P.view)
  orderSettings(@Ctx() ctx: RequestContext): Promise<OrderSettings> {
    return withOrderOpsErrors(() => this.actions.getSettings(ctx));
  }

  /** Adds a cancel reason (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  createCancelReason(@Ctx() ctx: RequestContext, @Args('input') input: unknown): Promise<CancelReasonRow> {
    return withOrderOpsErrors(() => this.actions.createReason(ctx, input));
  }

  /** Edits a cancel reason (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  updateCancelReason(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<CancelReasonRow> {
    return withOrderOpsErrors(() => this.actions.updateReason(ctx, id, input));
  }

  /** Archives a cancel reason (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  archiveCancelReason(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<CancelReasonRow> {
    return withOrderOpsErrors(() => this.actions.archiveReason(ctx, id));
  }

  /** Adds the suggested cancel reasons the first time (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  seedSuggestedCancelReasons(@Ctx() ctx: RequestContext): Promise<CancelReasonView[]> {
    return withOrderOpsErrors(() => this.actions.seedSuggestedReasons(ctx));
  }

  /** Adds a custom status (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  createCustomStatus(@Ctx() ctx: RequestContext, @Args('input') input: unknown): Promise<CustomStatusRow> {
    return withOrderOpsErrors(() => this.actions.createStatus(ctx, input));
  }

  /** Edits a custom status (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  updateCustomStatus(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<CustomStatusRow> {
    return withOrderOpsErrors(() => this.actions.updateStatus(ctx, id, input));
  }

  /** Replaces the two switches (store.settings.edit). */
  @Mutation()
  @requirePermission(P.settingsEdit)
  updateOrderSettings(@Ctx() ctx: RequestContext, @Args('input') input: unknown): Promise<OrderSettings> {
    return withOrderOpsErrors(() => this.actions.putSettings(ctx, input));
  }
}

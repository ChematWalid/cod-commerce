import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import {
  cancelReasonCreateSchema,
  cancelReasonPatchSchema,
  customStatusCreateSchema,
  customStatusPatchSchema,
  type OrderSettings,
  orderSettingsSchema,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { type CancelReasonView, CancelReasonsService } from '../application/cancel-reasons.service';
import { CustomStatusesService } from '../application/custom-statuses.service';
import { OrderSettingsService } from '../application/order-settings.service';
import { CancelReasonUnknownError, CustomStatusUnknownError, OrderSettingsConflictError } from '../domain/errors';
import type { CancelReasonRow } from '../domain/ports/cancel-reason-store.port';
import type { CustomStatusRow } from '../domain/ports/custom-status-store.port';
import { idOf, parseInput } from './request-body';

const reasonIdOf = (id: unknown): string => idOf(id, () => new CancelReasonUnknownError());
const statusIdOf = (id: unknown): string => idOf(id, () => new CustomStatusUnknownError());

/** The caller's business scope on `ctx`, taken from the tenant guard (never from the path or body, ADR 0002). */
const scopeOf = (ctx: RequestContext): TenantScope => new RequestTenantScope(ctx, tenantOf(ctx).businessId);

/**
 * One path per settings action for both API surfaces (pattern of `OfferActions`): parse with the shared schema, take
 * the tenant from the request, run the use case, a write in one tenant transaction with its activity row. Handlers
 * only add their permission and error mapping.
 */
@Injectable()
export class SettingsActions {
  constructor(
    private readonly reasons: CancelReasonsService,
    private readonly statuses: CustomStatusesService,
    private readonly settings: OrderSettingsService,
    private readonly transactions: TenantTransaction,
  ) {}

  /** The business's cancel reasons, each with its order count over the caller's stores. */
  listReasons(ctx: RequestContext): Promise<CancelReasonView[]> {
    return this.reasons.list(scopeOf(ctx), tenantOf(ctx).storeIds);
  }

  createReason(ctx: RequestContext, body: unknown): Promise<CancelReasonRow> {
    const input = parseInput(cancelReasonCreateSchema, body);
    return this.write(ctx, (scope) => this.reasons.create(scope, input));
  }

  updateReason(ctx: RequestContext, id: unknown, body: unknown): Promise<CancelReasonRow> {
    const reasonId = reasonIdOf(id);
    const patch = parseInput(cancelReasonPatchSchema, body);
    return this.write(ctx, (scope) => this.reasons.update(scope, reasonId, patch));
  }

  archiveReason(ctx: RequestContext, id: unknown): Promise<CancelReasonRow> {
    const reasonId = reasonIdOf(id);
    return this.write(ctx, (scope) => this.reasons.archive(scope, reasonId));
  }

  /** Seeds the suggested reasons once; a call that lost the race to make the settings row retries once and no-ops. */
  async seedSuggestedReasons(ctx: RequestContext): Promise<CancelReasonView[]> {
    const { storeIds } = tenantOf(ctx);
    const seed = (): Promise<CancelReasonView[]> =>
      this.write(ctx, (scope) => this.reasons.seedSuggested(scope, storeIds));
    try {
      return await seed();
    } catch (error: unknown) {
      if (error instanceof OrderSettingsConflictError) return seed();
      throw error;
    }
  }

  listStatuses(ctx: RequestContext): Promise<readonly CustomStatusRow[]> {
    return this.statuses.list(scopeOf(ctx));
  }

  createStatus(ctx: RequestContext, body: unknown): Promise<CustomStatusRow> {
    const input = parseInput(customStatusCreateSchema, body);
    return this.write(ctx, (scope) => this.statuses.create(scope, input));
  }

  updateStatus(ctx: RequestContext, id: unknown, body: unknown): Promise<CustomStatusRow> {
    const statusId = statusIdOf(id);
    const patch = parseInput(customStatusPatchSchema, body);
    return this.write(ctx, (scope) => this.statuses.update(scope, statusId, patch));
  }

  getSettings(ctx: RequestContext): Promise<OrderSettings> {
    return this.settings.get(scopeOf(ctx));
  }

  putSettings(ctx: RequestContext, body: unknown): Promise<OrderSettings> {
    const input = parseInput(orderSettingsSchema, body);
    return this.write(ctx, (scope) => this.settings.put(scope, input));
  }

  /** Runs `work` in a tenant transaction its stores and activity row join (D66). */
  private write<T>(ctx: RequestContext, work: (scope: TenantScope) => Promise<T>): Promise<T> {
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  }
}

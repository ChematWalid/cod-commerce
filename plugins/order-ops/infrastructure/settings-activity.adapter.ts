import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { RequestTenantScope, requestContextOf } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  cancelReasonActivityDiffSchema,
  customStatusActivityDiffSchema,
  orderActivityDiffSchema,
  orderSettingsActivityDiffSchema,
  type StoreId,
  type TenantScope,
  toStoreId,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus, type RequestContext } from '@vendure/core';
import type { ExportContext } from '../application/export-context';
import { ACTIVITY_USER_AGENT_MAX_LENGTH } from '../domain/constants';
import type { OrderActivity, OrderActivityPort } from '../domain/ports/order-actions.port';
import type { OrderExportActivity, OrderExportActivityPort } from '../domain/ports/order-export.port';
import type { SettingsActivity, SettingsActivityPort } from '../domain/ports/settings-activity.port';

const NO_RELATIONS: never[] = [];

/** The Vendure administrator behind the request's session, or null for none (the platform). */
export async function administratorIdOf(
  administrators: AdministratorService,
  ctx: RequestContext,
): Promise<number | null> {
  const userId = ctx.activeUserId;
  if (userId === undefined) return null;
  const administrator = await administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
  return administrator === undefined ? null : (administrator.id as number);
}

/** What an activity row says beyond its actor and origin. */
interface ActivitySubject {
  readonly entityId: string;
  readonly diff: Record<string, unknown>;
  readonly action: string;
  readonly summary: string;
  readonly entityType: string;
  readonly storeId?: StoreId;
}

/** The actor a worker's row records: the job's, since a worker has no session. */
interface JobActor {
  readonly administratorId: number | null;
}

/** The row's entity id and its diff, parsed by the strict shared schema so no value beyond field names is logged. */
function subjectOf(
  scope: TenantScope,
  activity: SettingsActivity,
): { entityId: string; diff: Record<string, unknown> } {
  switch (activity.entityType) {
    case ACTIVITY_ENTITY_TYPES.CANCEL_REASON: {
      const diff = cancelReasonActivityDiffSchema.parse(activity.diff);
      return { entityId: diff.cancelReasonId, diff };
    }
    case ACTIVITY_ENTITY_TYPES.CUSTOM_STATUS: {
      const diff = customStatusActivityDiffSchema.parse(activity.diff);
      return { entityId: diff.customStatusId, diff };
    }
    case ACTIVITY_ENTITY_TYPES.ORDER_SETTINGS:
      // One settings row per business: the business names it.
      return { entityId: scope.businessId, diff: orderSettingsActivityDiffSchema.parse(activity.diff) };
  }
}

/**
 * {@link SettingsActivityPort} and {@link OrderActivityPort} on rbac's activity log through its blocking event: the row
 * joins the caller's transaction (D66), with the acting administrator, the client address and user agent of the
 * request. Each diff is parsed by its strict shared schema, so no value beyond field names is logged.
 */
@Injectable()
export class SettingsActivityAdapter
  implements SettingsActivityPort, OrderActivityPort, OrderExportActivityPort<ExportContext<RequestContext>>
{
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  /** @throws Error for a scope made outside a request: a settings write always has one. */
  record(scope: TenantScope, activity: SettingsActivity): Promise<void> {
    const { action, summary, entityType } = activity;
    return this.publish(scope, { ...subjectOf(scope, activity), action, summary, entityType });
  }

  /** One order action's row, on the order's store so a store-limited viewer sees it. */
  recordOrder(scope: TenantScope, activity: OrderActivity): Promise<void> {
    const diff = orderActivityDiffSchema.parse(activity.diff);
    return this.publish(scope, {
      entityId: diff.codOrderId,
      diff,
      action: activity.action,
      summary: activity.summary,
      entityType: ACTIVITY_ENTITY_TYPES.ORDER,
      storeId: toStoreId(activity.storeId),
    });
  }

  /** An order export's row, on the exported store: the template, format and row count, never a buyer value. */
  recordExport(ctx: ExportContext<RequestContext>, activity: OrderExportActivity): Promise<void> {
    const { exportId, template, format, rowCount } = activity;
    return this.publish(
      new RequestTenantScope(ctx.request, ctx.businessId),
      {
        entityId: exportId,
        diff: { template, format, rowCount },
        action: ACTIVITY_ACTIONS.ORDER_EXPORTED,
        summary: `Export: ${String(rowCount)} orders (${format})`,
        entityType: ACTIVITY_ENTITY_TYPES.CATALOG_JOB,
        storeId: toStoreId(activity.storeId),
      },
      ctx.job,
    );
  }

  /**
   * Publishes the row with the request's actor, address and agent. A worker's row (`job`) has no session: its actor is
   * the job's, and its business is named, since no tenant guard ran.
   */
  private async publish(scope: TenantScope, subject: ActivitySubject, job?: JobActor): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('An activity row needs the request that made the change');
    const agent = ctx.req?.headers['user-agent'];
    const entry = {
      ...subject,
      actorAdministratorId: job === undefined ? await administratorIdOf(this.administrators, ctx) : job.administratorId,
      ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
      userAgent: typeof agent === 'string' ? agent.slice(0, ACTIVITY_USER_AGENT_MAX_LENGTH) : null,
    };
    const named = job === undefined ? undefined : { businessId: scope.businessId };
    await this.events.publish(new ActivityRecordEvent(ctx, entry, named));
  }
}

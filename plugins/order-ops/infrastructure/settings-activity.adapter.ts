import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { requestContextOf } from '@cod/plugin-tenancy';
import {
  ACTIVITY_ENTITY_TYPES,
  cancelReasonActivityDiffSchema,
  customStatusActivityDiffSchema,
  orderSettingsActivityDiffSchema,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus, type RequestContext } from '@vendure/core';
import { ACTIVITY_USER_AGENT_MAX_LENGTH } from '../domain/constants';
import type { SettingsActivity, SettingsActivityPort } from '../domain/ports/settings-activity.port';

const NO_RELATIONS: never[] = [];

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
 * {@link SettingsActivityPort} on rbac's activity log through its blocking event: the row joins the caller's
 * transaction (D66), with the acting administrator, the client address and user agent of the request.
 */
@Injectable()
export class SettingsActivityAdapter implements SettingsActivityPort {
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  /** @throws Error for a scope made outside a request: a settings write always has one. */
  async record(scope: TenantScope, activity: SettingsActivity): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A settings activity row needs the request that made the change');
    const agent = ctx.req?.headers['user-agent'];
    const entry = {
      ...subjectOf(scope, activity),
      action: activity.action,
      summary: activity.summary,
      entityType: activity.entityType,
      actorAdministratorId: await this.administratorIdOf(ctx),
      ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
      userAgent: typeof agent === 'string' ? agent.slice(0, ACTIVITY_USER_AGENT_MAX_LENGTH) : null,
    };
    await this.events.publish(new ActivityRecordEvent(ctx, entry));
  }

  private async administratorIdOf(ctx: RequestContext): Promise<number | null> {
    const userId = ctx.activeUserId;
    if (userId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    return administrator === undefined ? null : (administrator.id as number);
  }
}

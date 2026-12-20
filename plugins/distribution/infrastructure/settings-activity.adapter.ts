import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus, type RequestContext } from '@vendure/core';
import { ACTIVITY_USER_AGENT_MAX_LENGTH } from '../domain/constants';
import type { DistributionActivity, DistributionActivityLog } from '../domain/ports/distribution-activity.port';

const NO_RELATIONS: never[] = [];

/** An activity row needs the request that made the change: a settings or rules write always has one. */
export class DistributionActivityOutsideRequestError extends Error {
  constructor() {
    super('A distribution activity row needs the request that made the change');
    this.name = 'DistributionActivityOutsideRequestError';
  }
}

async function administratorIdOf(administrators: AdministratorService, ctx: RequestContext): Promise<number | null> {
  const userId = ctx.activeUserId;
  if (userId === undefined) return null;
  const administrator = await administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
  return administrator === undefined ? null : (administrator.id as number);
}

/**
 * {@link DistributionActivityLog} on rbac's activity log through its blocking event (pattern of order-ops'
 * `SettingsActivityAdapter`): the row joins the caller's transaction (D66), with the acting administrator, the client
 * address and user agent. The settings row is the business's (one per business), so the business names it.
 */
@Injectable()
export class DistributionActivityAdapter implements DistributionActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  /** @throws {DistributionActivityOutsideRequestError} for a scope made outside a request. */
  async record(scope: TenantScope, activity: DistributionActivity): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new DistributionActivityOutsideRequestError();
    const agent = ctx.req?.headers['user-agent'];
    const { action, summary, entityType, diff } = activity;
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        action,
        summary,
        entityType,
        entityId: 'entityId' in activity ? activity.entityId : scope.businessId,
        diff,
        actorAdministratorId: await administratorIdOf(this.administrators, ctx),
        ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
        userAgent: typeof agent === 'string' ? agent.slice(0, ACTIVITY_USER_AGENT_MAX_LENGTH) : null,
      }),
    );
  }
}

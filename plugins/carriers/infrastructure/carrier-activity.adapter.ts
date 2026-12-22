import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { ACTIVITY_ENTITY_TYPES, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus, type RequestContext } from '@vendure/core';
import { ACTIVITY_USER_AGENT_MAX_LENGTH } from '../domain/constants';
import type { CarrierActivity, CarrierActivityLog } from '../domain/ports/carrier-activity.port';
import { contextOf } from './scope-context';

const NO_RELATIONS: never[] = [];

/**
 * {@link CarrierActivityLog} on rbac's activity log through its blocking event (pattern of distribution's adapter): the
 * row joins the caller's transaction (D66), with the acting administrator, the client address and the user agent.
 */
@Injectable()
export class CarrierActivityAdapter implements CarrierActivityLog {
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  async record(scope: TenantScope, activity: CarrierActivity): Promise<void> {
    const ctx = contextOf(scope);
    const agent = ctx.req?.headers['user-agent'];
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        ...activity,
        entityType: ACTIVITY_ENTITY_TYPES.CARRIER_ACCOUNT,
        actorAdministratorId: await this.administratorIdOf(ctx),
        ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
        userAgent: typeof agent === 'string' ? agent.slice(0, ACTIVITY_USER_AGENT_MAX_LENGTH) : null,
      }),
    );
  }

  private async administratorIdOf(ctx: RequestContext): Promise<number | null> {
    if (ctx.activeUserId === undefined) return null;
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId, NO_RELATIONS);
    return administrator === undefined ? null : (administrator.id as number);
  }
}

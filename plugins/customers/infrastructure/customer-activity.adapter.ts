import { ClientIpResolver } from '@cod/plugin-rate-limit';
import { ActivityRecordEvent } from '@cod/plugin-rbac/member-access';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, EventBus } from '@vendure/core';
import type { CustomerActivity, CustomerActivityPort } from '../application/ports/customers-api.port';
import { ACTIVITY_USER_AGENT_MAX_LENGTH } from '../domain/constants';

const NO_RELATIONS: never[] = [];

/**
 * {@link CustomerActivityPort} on rbac's activity log through its blocking event (D66): the row joins the caller's
 * transaction, with the acting administrator, the client address and user agent. A customer row names no store: the
 * customer is business-wide (D4700).
 */
@Injectable()
export class CustomerActivityAdapter implements CustomerActivityPort {
  constructor(
    private readonly events: EventBus,
    private readonly administrators: AdministratorService,
    private readonly ips: ClientIpResolver,
  ) {}

  /** @throws Error for a scope made outside a request: a customers write always has one. */
  async record(scope: TenantScope, activity: CustomerActivity): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A customers activity row needs the request that made it');
    const userId = ctx.activeUserId;
    const administrator =
      userId === undefined ? undefined : await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    const agent = ctx.req?.headers['user-agent'];
    await this.events.publish(
      new ActivityRecordEvent(ctx, {
        ...activity,
        diff: { ...activity.diff },
        actorAdministratorId: administrator === undefined ? null : (administrator.id as number),
        ip: ctx.req === undefined ? null : this.ips.resolve(ctx.req),
        userAgent: typeof agent === 'string' ? agent.slice(0, ACTIVITY_USER_AGENT_MAX_LENGTH) : null,
      }),
    );
  }
}

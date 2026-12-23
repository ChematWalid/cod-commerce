import type { BusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { idsAreEqual, type RequestContext, RequestContextService, UserService } from '@vendure/core';
import type { TenantContextResolverPort } from '../application/ports/tenant-context-resolver.port';
import { TENANT_CONTEXT_RESOLVER } from '../application/tokens';
import { rememberTenant } from './tenant-of';

/** Who asked for a job and on which store's channel, as the job's own row says. */
export interface MemberRef {
  readonly businessId: BusinessId;
  readonly userId: string;
  readonly channelId: string;
}

/**
 * A member's admin context for a job they asked for: the roles they hold now and the tenant the guard would resolve,
 * so the job checks reach exactly as their request did. The ref comes from the job's row, never from client input.
 */
@Injectable()
export class MemberContexts {
  constructor(
    private readonly contexts: RequestContextService,
    private readonly users: UserService,
    @Inject(TENANT_CONTEXT_RESOLVER) private readonly resolver: TenantContextResolverPort<RequestContext>,
  ) {}

  /** `undefined` for a removed member, one without a role on that store any more, and a suspended business. */
  async of({ businessId, userId, channelId }: MemberRef): Promise<RequestContext | undefined> {
    const user = await this.users.getUserById(await this.contexts.create({ apiType: 'admin' }), userId);
    if (user === undefined || user.deletedAt !== null) return undefined;
    const channel = user.roles.flatMap((role) => role.channels).find(({ id }) => idsAreEqual(id, channelId));
    if (channel === undefined) return undefined;
    const ctx = await this.contexts.create({ apiType: 'admin', user, channelOrToken: channel });
    const tenant = await this.resolver.resolve(ctx);
    if (tenant?.businessId !== businessId) return undefined;
    rememberTenant(ctx, tenant);
    return ctx;
  }
}

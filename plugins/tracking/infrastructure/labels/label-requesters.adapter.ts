import { ActionStores } from '@cod/plugin-order-ops';
import { MemberContexts, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import type { PermissionKey, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { LabelRequester, LabelRequesters } from '../../domain/ports/label-jobs.port';

const PRINT: PermissionKey = 'orders.print-labels';

/** {@link LabelRequesters} on tenancy's member contexts. */
@Injectable()
export class LabelRequestersAdapter implements LabelRequesters<RequestContext> {
  constructor(
    private readonly members: MemberContexts,
    private readonly stores: ActionStores,
  ) {}

  of(ctx: RequestContext): LabelRequester {
    return { userId: String(ctx.activeUserId), channelId: String(ctx.channelId) };
  }

  scopeOf(ctx: RequestContext): TenantScope {
    return new RequestTenantScope(ctx, tenantOf(ctx).businessId);
  }

  async contextOf({ businessId }: TenantScope, requester: LabelRequester): Promise<RequestContext | undefined> {
    const ctx = await this.members.of({ businessId, ...requester });
    if (ctx === undefined) return undefined;
    const held = (await this.stores.holdings(ctx, [PRINT])).get(PRINT);
    return held === undefined || held.size === 0 ? undefined : ctx;
  }
}

import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import type { OrderBuyerStanding } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { OrderListStandings } from '../domain/ports/order-list.port';
import { BanCapabilities } from './detail/ban-capability.registry';

/** {@link OrderListStandings} on the registered ban capability, read in the request's own business only (#525). */
@Injectable()
export class RegisteredListStandings implements OrderListStandings<RequestContext> {
  constructor(private readonly capability: BanCapabilities) {}

  async of(ctx: RequestContext, phones: readonly string[]): Promise<ReadonlyMap<string, OrderBuyerStanding>> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const found = await this.capability.standingsOf(scope, phones, 'list');
    return new Map([...found].map(([phone, { isBanned, banReason }]) => [phone, { isBanned, banReason }]));
  }
}

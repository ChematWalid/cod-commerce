import { asOperationContext, BusinessStoreDirectory, RequestTenantScope } from '@cod/plugin-tenancy';
import { type TenantScope, toSnowflake } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import { RECLAIM_BUSINESS_PAGE } from '../domain/constants';
import type { BusinessPage, BusinessPages } from '../domain/ports/reclaim.port';

/**
 * {@link BusinessPages} on tenancy's platform-wide directory (m3): each active business with its own scope, one admin
 * context per page. A suspended business is passed over, as the tenant guard would refuse it.
 * shortcut: every active business is read every 5 min, page assignment_settings rows with reclaim on when businesses
 * pass ~10 000 (D4415).
 */
@Injectable()
export class TenancyBusinessPages implements BusinessPages {
  constructor(
    @Inject(BusinessStoreDirectory) private readonly directory: BusinessStoreDirectory,
    @Inject(RequestContextService) private readonly contexts: RequestContextService,
  ) {}

  async after(afterId: string | undefined): Promise<BusinessPage> {
    const ctx = await this.contexts.create({ apiType: 'admin' });
    const operation = asOperationContext(ctx);
    const after = afterId === undefined ? undefined : toSnowflake(afterId);
    const page = await this.directory.allBusinessIds(operation, after, RECLAIM_BUSINESS_PAGE);
    const scopes: TenantScope[] = [];
    for (const { id } of page) {
      if (await this.directory.isActiveBusiness(operation, id)) scopes.push(new RequestTenantScope(ctx, id));
    }
    return { scopes, nextAfter: page.length < RECLAIM_BUSINESS_PAGE ? undefined : page.at(-1)?.id };
  }
}

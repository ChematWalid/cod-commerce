import { asOperationContext, BusinessStoreDirectory, RequestTenantScope } from '@cod/plugin-tenancy';
import { type TenantScope, toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import type { LateBusinesses } from '../domain/ports/late-scan.port';

const PAGE = 100;

/**
 * {@link LateBusinesses} on tenancy's platform-wide directory: each active business with its own scope.
 * shortcut: every active business is read every hour, list only those with a parcel on the way when they pass ~10 000.
 */
@Injectable()
export class LateBusinessesAdapter implements LateBusinesses {
  constructor(
    private readonly directory: BusinessStoreDirectory,
    private readonly contexts: RequestContextService,
  ) {}

  async after(id: string | undefined) {
    const ctx = await this.contexts.create({ apiType: 'admin' });
    const operation = asOperationContext(ctx);
    const after = id === undefined ? undefined : toSnowflake(id);
    const page = await this.directory.allBusinessIds(operation, after, PAGE);
    const scopes: TenantScope[] = [];
    for (const business of page) {
      if (await this.directory.isActiveBusiness(operation, business.id)) {
        scopes.push(new RequestTenantScope(ctx, business.id));
      }
    }
    return { scopes, nextAfter: page.length < PAGE ? undefined : page.at(-1)?.id };
  }
}

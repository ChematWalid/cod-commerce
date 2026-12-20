import { asOperationContext, BusinessStoreDirectory, RequestTenantScope } from '@cod/plugin-tenancy';
import type { StoreId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import type { SummaryStore, SummaryStoreDirectory } from '../application/ports/daily-summary.port';

/** {@link SummaryStoreDirectory} on tenancy's platform-wide directory, each store with its business's scope. */
@Injectable()
export class TenancySummaryStores implements SummaryStoreDirectory {
  constructor(
    @Inject(BusinessStoreDirectory) private readonly directory: BusinessStoreDirectory,
    @Inject(RequestContextService) private readonly contexts: RequestContextService,
  ) {}

  async activeStoresAfter(afterId: StoreId | undefined, limit: number): Promise<readonly SummaryStore[]> {
    const ctx = await this.contexts.create({ apiType: 'admin' });
    const links = await this.directory.activeStoreLinks(asOperationContext(ctx), afterId, limit);
    return links.map(({ businessId, storeId }) => ({ scope: new RequestTenantScope(ctx, businessId), storeId }));
  }
}

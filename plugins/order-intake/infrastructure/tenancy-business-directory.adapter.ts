import { asOperationContext as asTenancyContext, BusinessStoreDirectory } from '@cod/plugin-tenancy';
import { toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AbandonedBusinessDirectoryPort } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-context';

/** {@link AbandonedBusinessDirectoryPort} on tenancy's platform-wide directory, which answers ids only. */
@Injectable()
export class TenancyBusinessDirectory implements AbandonedBusinessDirectoryPort {
  constructor(private readonly directory: BusinessStoreDirectory) {}

  async businessIdsAfter(
    ctx: OperationContext,
    afterId: string | undefined,
    limit: number,
  ): Promise<readonly string[]> {
    const after = afterId === undefined ? undefined : toSnowflake(afterId);
    const businesses = await this.directory.allBusinessIds(asTenancyContext(toRequestContext(ctx)), after, limit);
    return businesses.map((business) => String(business.id));
  }
}

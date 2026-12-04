import { CodOrderReader } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { CancelReasonUsagePort } from '../domain/ports/cancel-reason-usage.port';

/** {@link CancelReasonUsagePort} on order intake's `cod_order` reader (D4100, M2). */
@Injectable()
export class CancelReasonUsageAdapter implements CancelReasonUsagePort {
  constructor(private readonly orders: CodOrderReader) {}

  async countByReason(scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    const counts = await this.orders.countByCancelReason(scope, storeIds);
    return new Map(counts.map(({ cancelReasonId, count }) => [cancelReasonId, count]));
  }
}

import type { TenantScope } from '@cod/shared';
import type { ClaimedRequest, DashboardOrderRequestStore } from '../../domain/ports/dashboard-order-request.port';

/** The claims in memory, per business and key, as the unique index keeps them. */
export class InMemoryRequests implements DashboardOrderRequestStore {
  readonly rows = new Map<string, { bodyHash: string; codOrderId: string | null }>();

  claim(scope: TenantScope, key: string, bodyHash: string): Promise<boolean> {
    const id = `${scope.businessId}:${key}`;
    if (this.rows.has(id)) return Promise.resolve(false);
    this.rows.set(id, { bodyHash, codOrderId: null });
    return Promise.resolve(true);
  }

  find(scope: TenantScope, key: string): Promise<ClaimedRequest | null> {
    return Promise.resolve(this.rows.get(`${scope.businessId}:${key}`) ?? null);
  }

  fill(scope: TenantScope, key: string, codOrderId: string): Promise<void> {
    const row = this.rows.get(`${scope.businessId}:${key}`);
    if (row !== undefined) row.codOrderId = codOrderId;
    return Promise.resolve();
  }
}

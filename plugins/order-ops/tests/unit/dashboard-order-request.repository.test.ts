import { RequestTenantScope, type SnowflakeIdGeneratorPort, type TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { PgDashboardOrderRequests } from '../../infrastructure/dashboard-order-request.repository';

const BUSINESS = toBusinessId('1');
const ctx = {} as RequestContext;

/** The claim's store over a connection that answers `rows` and records the context each statement ran on. */
function requestsAnswering(rows: unknown[]): { store: PgDashboardOrderRequests; contexts: RequestContext[] } {
  const contexts: RequestContext[] = [];
  const connection = {
    getRepository: (on: RequestContext) => {
      contexts.push(on);
      return { query: () => Promise.resolve(rows) };
    },
  } as unknown as TransactionalConnection;
  const repositories = { for: () => ({}) } as unknown as TenantRepositoryFactory;
  const ids: SnowflakeIdGeneratorPort = { next: () => '9001' } as unknown as SnowflakeIdGeneratorPort;
  return { store: new PgDashboardOrderRequests(repositories, connection, ids), contexts };
}

describe('PgDashboardOrderRequests.claim (D4300)', () => {
  it("claims on the request's transaction: true for a new key, false for a key already claimed", async () => {
    // Arrange
    const scope = new RequestTenantScope(ctx, BUSINESS);
    const fresh = requestsAnswering([{ id: '9001' }]);
    const taken = requestsAnswering([]);

    // Act
    const claimed = [await fresh.store.claim(scope, 'k', 'h'), await taken.store.claim(scope, 'k', 'h')];

    // Assert
    expect(claimed).toEqual([true, false]);
    expect(fresh.contexts).toEqual([ctx]);
  });

  it('refuses to claim outside a request transaction, running no statement', async () => {
    // Arrange
    const { store, contexts } = requestsAnswering([{ id: '9001' }]);

    // Act
    const claim = store.claim({ businessId: BUSINESS }, 'k', 'h');

    // Assert
    await expect(claim).rejects.toThrow('An idempotency claim needs the request transaction');
    expect(contexts).toEqual([]);
  });
});

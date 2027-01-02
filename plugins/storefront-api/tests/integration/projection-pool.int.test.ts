import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { ProjectionService } from '../../application/projection.service';
import { asOperationContext } from '../../domain/ports/operation-context';
import { ProjectionKit, scopeOf, until } from './projection-kit';
import { storefrontSuite } from './storefront-kit';

const CONNECTIONS = 4;
const suite = storefrontSuite(938, {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  poolSize: CONNECTIONS,
});
const projection = new ProjectionKit(suite);

describe('projection deliveries on a small connection pool (issue 485)', () => {
  it('finishes as many deliveries at once as the pool has connections', async () => {
    // Arrange
    const { kit, fixtures } = suite;
    const store = fixtures.a.stores[0];
    await kit.asOwner(fixtures.a, store);
    const productIds: string[] = [];
    for (let index = 0; index < CONNECTIONS; index += 1) {
      productIds.push((await kit.product(`Pool product ${String(index)}`)).id);
    }
    for (const id of productIds) await until(() => projection.deliveriesSettled(id, 1));
    const scope = scopeOf(fixtures.a, store);
    const service = kit.app.get(ProjectionService);
    let holding = 0;
    const deliver = async (productId: string) => {
      const ctx = await kit.app.get(RequestContextService).create({ apiType: 'admin' });
      return kit.app.get(TenantTransaction).run(ctx, scope, async (within) => {
        holding += 1;
        await until(() => Promise.resolve(holding === CONNECTIONS));
        return service.refreshProduct(asOperationContext(within), scope, productId);
      });
    };

    // Act
    const outcomes = await Promise.all(productIds.map(deliver));

    // Assert
    expect(outcomes).toEqual(productIds.map(() => undefined));
  });
});

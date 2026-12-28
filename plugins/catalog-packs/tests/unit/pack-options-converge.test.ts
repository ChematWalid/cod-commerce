import type { BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { RecomputePacksService } from '../../application/recompute-packs.service';
import type { StoreScope } from '../../domain/store-scope';
import {
  PackOptionsConvergeFailedError,
  PackOptionsConvergeService,
} from '../../infrastructure/pack-options-converge.service';
import { packWorld, SCOPE_A, SCOPE_B } from '../fakes/pack-world';
import { aPackRecord, aProduct } from '../support/builders';

const CTX = {} as RequestContext;

function arranged() {
  const world = packWorld();
  for (const scope of [SCOPE_A, SCOPE_B]) {
    world.catalog.put(scope, aProduct({ id: '11', price: 1500 }), aProduct({ id: '12', price: 2000 }));
    world.catalog.put(scope, aProduct({ id: '20', type: 'pack', price: 3150, weight: 0 }));
    world.packs.put(scope, aPackRecord('20'));
  }
  const suspended = new Set<string>();
  const broken = new Set<string>();
  const directory = {
    activeStoreLinks: (_ctx: unknown, after: string | undefined) =>
      Promise.resolve([SCOPE_A, SCOPE_B].filter((scope) => after === undefined || scope.storeId > after).slice(0, 1)),
    isActiveBusiness: (_ctx: unknown, businessId: string) => Promise.resolve(!suspended.has(businessId)),
  } as unknown as BusinessStoreDirectory;
  const contexts = {
    storeContext: (scope: StoreScope) =>
      broken.has(scope.storeId) ? Promise.reject(new Error('no channel')) : Promise.resolve(CTX),
  };
  const service = new PackOptionsConvergeService(
    directory,
    contexts,
    world.ports.packs,
    new RecomputePacksService(world.ports),
  );
  return { ...world, service, suspended, broken };
}

describe('PackOptionsConvergeService (migrate, D6724)', () => {
  it('fills the options of the packs of every store, and changes nothing the second time', async () => {
    // Arrange
    const { service, catalog } = arranged();

    // Act
    const first = await service.convergeAll(CTX);
    const writesOfTheFirstRun = catalog.writes.length;
    await service.convergeAll(CTX);

    // Assert
    expect(first).toEqual({ stores: 2, packs: 2 });
    expect(writesOfTheFirstRun).toBe(2);
    expect(catalog.writes).toHaveLength(2);
    expect(catalog.optionsOf(SCOPE_A, '20')).toHaveLength(1);
    expect(catalog.optionsOf(SCOPE_B, '20')).toHaveLength(1);
  });

  it('leaves the stores of a suspended business alone', async () => {
    // Arrange
    const { service, catalog, suspended } = arranged();
    suspended.add(SCOPE_A.businessId);

    // Act
    const report = await service.convergeAll(CTX);

    // Assert
    expect(report).toEqual({ stores: 1, packs: 1 });
    expect(catalog.optionsOf(SCOPE_A, '20')).toEqual([]);
  });

  it('converges the other stores, then fails naming the one that could not be', async () => {
    // Arrange
    const { service, catalog, broken } = arranged();
    broken.add(SCOPE_A.storeId);

    // Act
    const run = service.convergeAll(CTX);

    // Assert
    await expect(run).rejects.toBeInstanceOf(PackOptionsConvergeFailedError);
    await expect(run).rejects.toMatchObject({ failures: [{ ...SCOPE_A, reason: 'no channel' }] });
    expect(catalog.optionsOf(SCOPE_B, '20')).toHaveLength(1);
  });
});

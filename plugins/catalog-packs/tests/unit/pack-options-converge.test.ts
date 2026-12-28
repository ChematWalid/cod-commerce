import type { BusinessStoreDirectory } from '@cod/plugin-tenancy';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { RecomputePacksService } from '../../application/recompute-packs.service';
import { PackNotFoundError } from '../../domain/errors';
import { asOperationContext, type OperationContext } from '../../domain/ports/operation-context';
import type { StoreScope } from '../../domain/store-scope';
import {
  PackOptionsConvergeFailedError,
  PackOptionsConvergeService,
  type PackUpkeep,
} from '../../infrastructure/pack-options-converge.service';
import { packWorld, SCOPE_A, SCOPE_B } from '../fakes/pack-world';
import { aPackRecord, aProduct } from '../support/builders';

const CTX = {} as RequestContext;
const PACK_IDS = ['20', '21'];

class FaultyRecompute extends RecomputePacksService {
  readonly faults = new Map<string, () => Error>();
  readonly asked: string[] = [];

  override recomputePacks(ctx: OperationContext, scope: StoreScope, ids: readonly string[]): Promise<void> {
    this.asked.push(...ids);
    const fault = ids.map((id) => this.faults.get(id)).find((found) => found !== undefined);
    return fault === undefined ? super.recomputePacks(ctx, scope, ids) : Promise.reject(fault());
  }
}

function arranged() {
  const world = packWorld();
  for (const scope of [SCOPE_A, SCOPE_B]) {
    world.catalog.put(scope, aProduct({ id: '11', price: 1500 }), aProduct({ id: '12', price: 2000 }));
    for (const id of PACK_IDS) {
      world.catalog.put(scope, aProduct({ id, type: 'pack', price: 3150, weight: 0 }));
      world.packs.put(scope, aPackRecord(id));
    }
  }
  const closedStores = new Set<string>();
  const directory = {
    activeStoreLinks: (_ctx: unknown, after: string | undefined) =>
      Promise.resolve([SCOPE_A, SCOPE_B].filter((scope) => after === undefined || scope.storeId > after).slice(0, 1)),
  } as unknown as BusinessStoreDirectory;
  const upkeep = {
    storeContext: (scope: StoreScope) =>
      closedStores.has(scope.storeId) ? Promise.reject(new Error('no channel')) : Promise.resolve(CTX),
    withoutOptions: (_ctx: unknown, scope: StoreScope, ids: readonly string[]) =>
      Promise.resolve(ids.filter((id) => world.catalog.optionsOf(scope, id).length === 0)),
    byId: (ctx: RequestContext, scope: StoreScope, id: string) =>
      world.catalog.byId(asOperationContext(ctx), scope, id),
  } as unknown as PackUpkeep;
  const recomputing = new FaultyRecompute(world.ports);
  const service = new PackOptionsConvergeService(directory, upkeep, world.packs, recomputing);
  return { ...world, service, recomputing, closedStores };
}

describe('PackOptionsConvergeService (migrate, D6724)', () => {
  it('fills the packs of every store, and prices and writes nothing the second time', async () => {
    // Arrange
    const { service, catalog, recomputing } = arranged();

    // Act
    const first = await service.convergeAll(CTX);
    const second = await service.convergeAll(CTX);

    // Assert
    expect(first).toEqual({ stores: 2, packs: 4 });
    expect(second).toEqual({ stores: 2, packs: 0 });
    expect(recomputing.asked).toEqual([...PACK_IDS, ...PACK_IDS]);
    expect(catalog.writes).toHaveLength(4);
  });

  it('leaves a stale pack to the recompute its products will bring', async () => {
    // Arrange
    const { service, packs, recomputing } = arranged();
    packs.put(SCOPE_A, aPackRecord('20', { status: 'stale' }));

    // Act
    await service.convergeAll(CTX);

    // Assert
    expect(recomputing.asked).toEqual(['21', '20', '21']);
  });

  it('goes on after a broken pack, then fails naming it', async () => {
    // Arrange
    const { service, catalog, recomputing } = arranged();
    recomputing.faults.set('20', () => new Error('broken pack'));

    // Act
    const run = service.convergeAll(CTX);

    // Assert
    await expect(run).rejects.toBeInstanceOf(PackOptionsConvergeFailedError);
    await expect(run).rejects.toMatchObject({
      failures: [SCOPE_A, SCOPE_B].map((scope) => ({ ...scope, packProductId: '20', reason: 'broken pack' })),
    });
    expect(catalog.optionsOf(SCOPE_A, '21')).toHaveLength(1);
    expect(catalog.optionsOf(SCOPE_B, '21')).toHaveLength(1);
  });

  it('does not count a pack deleted meanwhile as a failure', async () => {
    // Arrange
    const { service, catalog, recomputing } = arranged();
    recomputing.faults.set('20', () => {
      for (const scope of [SCOPE_A, SCOPE_B]) catalog.remove(scope, '20');
      return new PackNotFoundError();
    });

    // Act
    const report = await service.convergeAll(CTX);

    // Assert
    expect(report).toEqual({ stores: 2, packs: 2 });
  });

  it('counts a pack that is still there and answers not found as a failure', async () => {
    // Arrange
    const { service, recomputing } = arranged();
    recomputing.faults.set('20', () => new PackNotFoundError());

    // Act
    const run = service.convergeAll(CTX);

    // Assert
    await expect(run).rejects.toBeInstanceOf(PackOptionsConvergeFailedError);
  });

  it('converges the other stores when one cannot be opened, then fails naming it', async () => {
    // Arrange
    const { service, catalog, closedStores } = arranged();
    closedStores.add(SCOPE_A.storeId);

    // Act
    const run = service.convergeAll(CTX);

    // Assert
    await expect(run).rejects.toMatchObject({
      failures: [{ ...SCOPE_A, packProductId: null, reason: 'no channel' }],
    });
    expect(catalog.optionsOf(SCOPE_B, '20')).toHaveLength(1);
  });
});

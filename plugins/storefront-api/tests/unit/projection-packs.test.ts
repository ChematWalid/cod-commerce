import { describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context';
import type { StoreScope } from '../../domain/store-scope';
import { STORE_A, STORE_B } from '../fakes/fake-storefront';
import type { InMemoryProjectionRepository } from '../fakes/in-memory-projection.repository';
import { ids, projectionWorld, sourceOf, WRITE_CTX } from '../support/projection-world';

describe('ProjectionService.refreshProduct of a product inside packs (D6745)', () => {
  const PACKS = ['20', '21', '22'];
  const packsAre = (...soldOut: readonly boolean[]) =>
    soldOut.map((isOut, index) => ({ productId: PACKS[index] ?? '', soldOut: isOut }));

  async function setUpPacks(behaviour: 'keep' | 'hide' = 'keep') {
    const world = projectionWorld(behaviour);
    world.catalog.put(STORE_A, sourceOf('7'));
    for (const id of PACKS) {
      world.catalog.put(STORE_A, sourceOf(id)).put(STORE_B, sourceOf(id));
      await world.service.refreshProduct(WRITE_CTX, STORE_A, id);
      await world.service.refreshProduct(WRITE_CTX, STORE_B, id);
    }
    world.locks.release(WRITE_CTX);
    world.locks.taken.length = 0;
    world.catalog.reads.length = 0;
    world.catalog.packReads.length = 0;
    world.catalog.packedAsks.length = 0;
    return world;
  }

  const stateOf = (projection: InMemoryProjectionRepository, scope: StoreScope) =>
    PACKS.map((id) => {
      const row = projection.rowsOf(scope).get(id);
      return [row?.soldOut, row?.listed];
    });

  it("takes the product's lock and writes one row when no pack holds it", async () => {
    const { catalog, locks, projection, service } = await setUpPacks();

    await service.refreshProduct(WRITE_CTX, STORE_A, '7');

    expect(locks.taken).toEqual([{ key: `product:${STORE_A.storeId}/7`, readsBefore: 0, wait: 'bounded' }]);
    expect(catalog.packedAsks).toHaveLength(1);
    expect(catalog.packReads).toEqual([]);
    expect(projection.marks).toEqual([]);
  });

  it("takes only the store's lock, then writes the product and its packs with two updates", async () => {
    const { catalog, locks, projection, service } = await setUpPacks();
    catalog.putPacks(STORE_A, '7', packsAre(true, false, true));

    await service.refreshProduct(WRITE_CTX, STORE_A, '7');

    expect(locks.taken).toEqual([{ key: `store:${STORE_A.storeId}`, readsBefore: 0, wait: 'bounded' }]);
    expect(catalog.reads).toEqual([`${STORE_A.storeId}/7`]);
    expect(catalog.packedAsks).toHaveLength(1);
    expect(catalog.packReads).toHaveLength(1);
    expect(projection.marks).toEqual([
      { productIds: ['20', '22'], soldOut: true, soldOutBehavior: 'keep' },
      { productIds: ['21'], soldOut: false, soldOutBehavior: 'keep' },
    ]);
    expect(projection.rowsOf(STORE_A).has('7')).toBe(true);
    expect(stateOf(projection, STORE_A)).toEqual([
      [true, true],
      [false, true],
      [true, true],
    ]);
    expect(stateOf(projection, STORE_B)).toEqual(PACKS.map(() => [false, true]));
  });

  it('makes one update when its packs all answer the same', async () => {
    const { catalog, projection, service } = await setUpPacks();
    catalog.putPacks(STORE_A, '7', packsAre(true, true, true));

    await service.refreshProduct(WRITE_CTX, STORE_A, '7');

    expect(projection.marks).toEqual([{ productIds: PACKS, soldOut: true, soldOutBehavior: 'keep' }]);
  });

  it('takes a sold-out pack off the list of a store that hides them, and back once it is on sale', async () => {
    const { catalog, projection, service } = await setUpPacks('hide');
    catalog.putPacks(STORE_A, '7', packsAre(true, false, false));
    await service.refreshProduct(WRITE_CTX, STORE_A, '7');
    const whileOut = stateOf(projection, STORE_A);
    catalog.putPacks(STORE_A, '7', packsAre(false, false, false));

    await service.refreshProduct(WRITE_CTX, STORE_A, '7');

    expect(whileOut).toEqual([
      [true, false],
      [false, true],
      [false, true],
    ]);
    expect(stateOf(projection, STORE_A)).toEqual(PACKS.map(() => [false, true]));
  });

  it('writes the packs again when the product itself is gone', async () => {
    const { catalog, projection, service } = await setUpPacks();
    await service.refreshProduct(WRITE_CTX, STORE_A, '7');
    catalog.drop(STORE_A, '7');
    catalog.putPacks(STORE_A, '7', packsAre(true));

    await service.refreshProduct(WRITE_CTX, STORE_A, '7');

    expect(ids(projection, STORE_A)).toEqual(PACKS);
    expect(stateOf(projection, STORE_A)[0]).toEqual([true, true]);
  });

  it('follows the stock and the setting as they are once the lock is free, not as they were before it', async () => {
    const { stores, catalog, locks, projection, service } = await setUpPacks('keep');
    const settings = asOperationContext({ transaction: 'settings' });
    catalog.putPacks(STORE_A, '7', packsAre(false));
    await locks.lockStore(settings, STORE_A, 'bounded');
    const delivery = service.refreshProduct(WRITE_CTX, STORE_A, '7');
    await new Promise((resolve) => setImmediate(resolve));

    stores.add(STORE_A, 'hide');
    catalog.putPacks(STORE_A, '7', packsAre(true));
    locks.release(settings);
    await delivery;

    expect(stateOf(projection, STORE_A)[0]).toEqual([true, false]);
  });
});

import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { ProductParcelFactsReader } from '../../index';
import { rawId } from './catalog-kit';
import { defaultContext, factsSuite } from './facts-kit';

const suite = factsSuite(1021, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
/** The whole settings block, as the editor sends it. */
const settingsOf = (nameInDelivery: string) => ({
  nameInDelivery,
  isFragile: false,
  allowParcelOpening: true,
  allowOutOfStockOrders: true,
  soldOut: false,
  quantityRules: { enabled: false, min: 1, step: 1 },
  orderManagerIds: [],
  customAttributes: [],
});
const NO_FACTS = { allowParcelOpening: false, nameInDelivery: null, weightGrams: null };

describe('ProductParcelFactsReader (P5.S1, M14)', () => {
  /** The facts as a worker reads them: no request, on the default channel. */
  const factsOf = async (business: BusinessFixture, storeId: string, productIds: readonly string[]) => {
    const scope = new RequestTenantScope(await defaultContext(suite), toBusinessId(business.businessId));
    return Object.fromEntries(await suite.app.get(ProductParcelFactsReader).of(scope, storeId, productIds));
  };

  it("reads each product's opening rule, delivery name and weight", async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const settings = settingsOf('Shoes');
    const set = rawId((await suite.kit.createProduct({ title: 'Parcel set', weight: 750, settings })).id);
    const bare = rawId((await suite.kit.createProduct({ title: 'Parcel bare' })).id);

    // Act
    const facts = await factsOf(a, a.stores[0].id, [set, bare, set, 'abc', '999999']);

    // Assert
    expect(facts).toEqual({
      [set]: { allowParcelOpening: true, nameInDelivery: 'Shoes', weightGrams: 750 },
      [bare]: NO_FACTS,
    });
  });

  it("never reads another store's or another business's product", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const settings = settingsOf('Secret');
    await suite.kit.asOwner(b);
    const foreign = rawId((await suite.kit.createProduct({ title: 'Parcel foreign', weight: 5, settings })).id);
    await suite.kit.asOwner(a, a.stores[1]);
    const otherStore = rawId((await suite.kit.createProduct({ title: 'Parcel other', weight: 5, settings })).id);

    // Act
    const inStore = await factsOf(a, a.stores[0].id, [foreign, otherStore]);
    const inForeignStore = await factsOf(a, b.stores[0].id, [foreign]);
    const own = await factsOf(b, b.stores[0].id, [foreign]);

    // Assert
    expect([inStore, inForeignStore]).toEqual([{}, {}]);
    expect(own).toEqual({ [foreign]: { allowParcelOpening: true, nameInDelivery: 'Secret', weightGrams: 5 } });
  });

  it('tells a live product of the store from a deleted one, whose facts stay for its parcels', async () => {
    const { a, b } = suite.fixtures;
    const settings = settingsOf('Kept');
    await suite.kit.asOwner(a);
    const live = rawId((await suite.kit.createProduct({ title: 'Parcel live', status: 'draft' })).id);
    const deleted = rawId((await suite.kit.createProduct({ title: 'Parcel deleted', settings })).id);
    await suite.kit.query('UPDATE product SET "deletedAt" = now() WHERE id = $1', [deleted]);
    const reader = suite.app.get(ProductParcelFactsReader);
    const has = async (business: BusinessFixture, storeId: string, productId: string) => {
      const scope = new RequestTenantScope(await defaultContext(suite), toBusinessId(business.businessId));
      return reader.hasLive(scope, storeId, productId);
    };
    const [first, second] = a.stores;

    expect([await has(a, first.id, live), await has(a, first.id, deleted)]).toEqual([true, false]);
    expect([await has(a, second.id, live), await has(a, first.id, 'abc')]).toEqual([false, false]);
    expect([await has(b, first.id, live), await has(b, b.stores[0].id, live)]).toEqual([false, false]);
    expect(Object.keys(await factsOf(a, first.id, [deleted]))).toEqual([deleted]);
  });
});

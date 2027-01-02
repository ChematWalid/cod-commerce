import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { expect, it } from 'vitest';
import { StoreProductsReader } from '../../index';
import { rawId } from './catalog-kit';
import { defaultContext, factsSuite, queriesOf } from './facts-kit';

const suite = factsSuite(857, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

it("pages through the products of a business's stores in one statement a page, and no other business's", async () => {
  const { a, b } = suite.fixtures;
  const made = async (title: string) => rawId((await suite.kit.createProduct({ title })).id);
  await suite.kit.asOwner(a);
  const first = { id: await made('First lamp'), name: 'First lamp', storeId: a.stores[0].id };
  await suite.kit.asOwner(b);
  await made('Foreign lamp');
  await suite.kit.asOwner(a, a.stores[1]);
  const second = { id: await made('Second lamp'), name: 'Second lamp', storeId: a.stores[1].id };
  const scope = new RequestTenantScope(await defaultContext(suite), toBusinessId(a.businessId));
  const reader = suite.app.get(StoreProductsReader);
  const after = { productId: second.id, storeId: second.storeId };

  expect(await reader.page(scope, { search: 'lamp', limit: 5 })).toEqual([second, first]);
  expect(await reader.page(scope, { search: 'lamp', after, limit: 5 })).toEqual([first]);
  expect(await reader.page(scope, { storeId: b.stores[0].id, limit: 5 })).toEqual([]);
  expect((await queriesOf(suite, () => reader.page(scope, { limit: 5 }))).product).toBe(1);
});

it('goes on with the other store of a product that two stores have', async () => {
  const { a } = suite.fixtures;
  await suite.kit.asOwner(a);
  const older = { id: rawId((await suite.kit.createProduct({ title: 'Old clock' })).id), name: 'Old clock' };
  const shared = { id: rawId((await suite.kit.createProduct({ title: 'Shared clock' })).id), name: 'Shared clock' };
  await suite.kit.query(
    `INSERT INTO product_channels_channel ("productId", "channelId")
     SELECT $1::int, id FROM channel WHERE token = $2`,
    [shared.id, a.stores[1].channelToken],
  );
  const scope = new RequestTenantScope(await defaultContext(suite), toBusinessId(a.businessId));
  const reader = suite.app.get(StoreProductsReader);
  const pageAfter = (last?: { readonly id: string; readonly storeId: string }) =>
    reader.page(scope, {
      ...{ search: 'clock', limit: 1 },
      ...(last !== undefined && { after: { productId: last.id, storeId: last.storeId } }),
    });

  const first = await pageAfter();
  const second = await pageAfter(first[0]);
  const third = await pageAfter(second[0]);

  expect([first, second, third]).toEqual([
    [{ ...shared, storeId: a.stores[1].id }],
    [{ ...shared, storeId: a.stores[0].id }],
    [{ ...older, storeId: a.stores[0].id }],
  ]);
  expect(await pageAfter(third[0])).toEqual([]);
});

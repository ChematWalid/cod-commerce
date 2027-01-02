import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Product, TransactionalConnection } from '@vendure/core';
import { expect, it } from 'vitest';
import { ProductNamesReader } from '../../index';
import { rawId } from './catalog-kit';
import { defaultContext, factsSuite } from './facts-kit';

const suite = factsSuite(1022, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

it("names the products of every store of a business, deleted ones too, and no other business's", async () => {
  const { a, b } = suite.fixtures;
  const made = async (title: string) => rawId((await suite.kit.createProduct({ title })).id);
  await suite.kit.asOwner(a);
  const [live, deleted] = [await made('A live one'), await made('A deleted one')];
  await suite.kit.asOwner(a, a.stores[1]);
  const inOtherStore = await made('One of the other store');
  await suite.kit.asOwner(b);
  const foreign = await made('A foreign one');
  const ctx = await defaultContext(suite);
  const products = suite.app.get(TransactionalConnection).getRepository(ctx, Product);
  await products.update({ id: Number(deleted) }, { deletedAt: new Date() });

  const scope = new RequestTenantScope(ctx, toBusinessId(a.businessId));
  const names = await suite.app
    .get(ProductNamesReader)
    .of(scope, [live, deleted, inOtherStore, foreign, 'abc', '999999']);

  expect(Object.fromEntries(names)).toEqual({
    ...{ [live]: 'A live one', [deleted]: 'A deleted one', [inOtherStore]: 'One of the other store' },
  });
});

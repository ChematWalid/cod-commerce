import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { catalogSuite, rawId } from './catalog-kit';

const suite = catalogSuite(918, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const DUPLICATE = `mutation ($id: ID!) {
  duplicateEntity(input: {
    entityName: "Product", entityId: $id,
    duplicatorInput: { code: "product-duplicator", arguments: [{ name: "includeVariants", value: "true" }] }
  }) { ... on DuplicateEntitySuccess { newEntityId } ... on DuplicateEntityError { duplicationError } }
}`;

const countingOf = async (productId: string) =>
  (
    await suite.kit.query<{ trackInventory: string }>(
      'SELECT "trackInventory" FROM product_variant WHERE "productId" = $1 ORDER BY id',
      [rawId(productId)],
    )
  ).map(({ trackInventory }) => trackInventory);

const PRODUCT = `mutation ($name: String!, $slug: String!) {
  createProduct(input: { translations: [{ languageCode: ar, name: $name, slug: $slug, description: "" }] }) { id }
}`;
const VARIANT = `mutation ($input: [CreateProductVariantInput!]!) { createProductVariants(input: $input) { id } }`;

describe("a variant added with Vendure's own mutation", () => {
  it.each([
    ['a', 'no word on counting', {}],
    ['b', 'the inherited setting', { trackInventory: 'INHERIT' }],
  ] as const)('is not counted in a store of business %s, with %s', async (key, _said, counting) => {
    await suite.kit.client.asSuperAdmin();
    suite.kit.client.setChannelToken(suite.fixtures[key].stores[0].channelToken);
    const slug = `added-${key}`;
    const { createProduct } = await suite.kit.gql<{ createProduct: { id: string } }>(PRODUCT, { name: slug, slug });
    const translations = [{ languageCode: 'ar', name: slug }];

    await suite.kit.gql(VARIANT, {
      input: [{ productId: createProduct.id, sku: slug, stockOnHand: 0, translations, ...counting }],
    });

    expect(await countingOf(createProduct.id)).toEqual(['FALSE']);
  });
});

describe("a product copied with Vendure's own duplicate", () => {
  it.each(['a', 'b'] as const)('is not counted, though the product of business %s is', async (key) => {
    const business: BusinessFixture = suite.fixtures[key];
    await suite.kit.asOwner(business);
    const optionGroups = [{ name: 'Size', values: ['S', 'M'] }];
    const { id } = await suite.kit.createProduct({ title: `Counted ${key}`, optionGroups });
    await suite.kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE "productId" = $1`, [rawId(id)]);
    await suite.kit.client.asSuperAdmin();
    suite.kit.client.setChannelToken(business.stores[0].channelToken);

    const { duplicateEntity } = await suite.kit.gql<{ duplicateEntity: { newEntityId: string } }>(DUPLICATE, { id });

    expect(await countingOf(duplicateEntity.newEntityId)).toEqual(['FALSE', 'FALSE']);
    expect(await countingOf(id)).toEqual(['TRUE', 'TRUE']);
  });
});

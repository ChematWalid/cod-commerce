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

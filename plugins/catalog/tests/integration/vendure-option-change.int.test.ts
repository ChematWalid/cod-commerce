import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { engineIdOf } from '@cod/shared';
import { DeletionResult, GlobalFlag } from '@vendure/common/lib/generated-types';
import {
  isGraphQlErrorResult,
  ProductOptionGroupService,
  ProductOptionService,
  ProductService,
  ProductVariantService,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import type { OptionGroupRecord } from '../../domain/product';
import type { OptionGroupSpec } from '../../domain/variant-matrix';
import { VendureOptionSync } from '../../infrastructure/vendure-option-sync';
import { coreIdOf } from '../../infrastructure/vendure-product-mapper';
import { catalogSuite, PRODUCT, type ProductResult, rawId } from './catalog-kit';
import { SoldOutKit } from './sold-out-kit';

const suite = catalogSuite(430, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const stock = new SoldOutKit(suite);
const PRODUCT_PRICE = 2500;
const KEPT_PRICE = 1234;
const LEFT = 37;

interface OptionChange {
  readonly title: string;
  readonly from: readonly OptionGroupSpec[];
  readonly to: readonly OptionGroupSpec[];
  readonly kept: readonly string[];
  readonly added: readonly (readonly string[])[];
}

const colour = (...values: string[]): OptionGroupSpec => ({ name: 'Colour', values });
const size = (...values: string[]): OptionGroupSpec => ({ name: 'Size', values });

const CHANGES: readonly OptionChange[] = [
  { title: 'no option to Size', from: [], to: [size('S', 'M', 'L')], kept: ['S'], added: [['M'], ['L']] },
  {
    title: 'Colour to Colour and Size',
    from: [colour('Red', 'Blue')],
    to: [colour('Red', 'Blue'), size('S', 'M')],
    kept: ['Red', 'S'],
    added: [
      ['Red', 'M'],
      ['Blue', 'S'],
      ['Blue', 'M'],
    ],
  },
  {
    title: 'Colour and Size to Size',
    from: [colour('Red', 'Blue'), size('S', 'M')],
    to: [size('S', 'M')],
    kept: ['S'],
    added: [['M']],
  },
  { title: 'one value to another', from: [colour('Red')], to: [colour('Crimson')], kept: ['Crimson'], added: [] },
];

const optionIdsOf = (groups: readonly OptionGroupRecord[], wanted: readonly string[]): number[] =>
  groups.map((group, index) => {
    const option = group.values.find(({ name }) => name === wanted[index]);
    if (option === undefined) throw new Error(`the product has no option ${String(wanted[index])}`);
    return engineIdOf(option.id);
  });

async function deleteStale(ctx: RequestContext, options: readonly string[], groups: readonly string[]): Promise<void> {
  const { kit } = suite;
  const answers = [];
  for (const id of options) answers.push(await kit.service(ProductOptionService).delete(ctx, id));
  for (const id of groups) answers.push(await kit.service(ProductOptionGroupService).delete(ctx, id, true));
  expect(answers.filter(({ result }) => result !== DeletionResult.DELETED)).toEqual([]);
}

async function changeOptions(product: ProductResult, { to, kept, added }: OptionChange): Promise<void> {
  const { kit, fixtures } = suite;
  const [products, variants] = [kit.service(ProductService), kit.service(ProductVariantService)];
  const ctx = await kit.contextOf(fixtures.a.stores[0]);
  const productId = coreIdOf(rawId(product.id));
  const [first, ...others] = product.variants.map(({ id }) => engineIdOf(coreIdOf(rawId(id))));
  if (first === undefined) throw new Error('the product has no variant');
  const current = product.optionGroups.map(({ id, name, values }) => ({
    id: coreIdOf(rawId(id)),
    name,
    values: values.map((value) => ({ id: coreIdOf(rawId(value.id)), name: value.name })),
  }));
  await kit.service(TransactionalConnection).withTransaction(ctx, async (tx) => {
    const language = tx.channel.defaultLanguageCode;
    const synced = await kit.service(VendureOptionSync).sync({ ctx: tx, productId, language }, current, to);
    if (others.length > 0) await variants.softDelete(tx, others);
    for (const groupId of synced.staleGroupIds) {
      const detached = await products.removeOptionGroupFromProduct(tx, productId, groupId, true);
      expect(isGraphQlErrorResult(detached)).toBe(false);
    }
    await variants.update(tx, [{ id: first, optionIds: optionIdsOf(synced.groups, kept) }]);
    await deleteStale(tx, synced.staleOptionIds, synced.staleGroupIds);
    const created = added.map((values, index) => ({
      productId,
      sku: `NEW-${product.id}-${String(index)}`,
      price: PRODUCT_PRICE,
      optionIds: optionIdsOf(synced.groups, values),
      translations: [{ languageCode: language, name: values.join(' / ') }],
      trackInventory: GlobalFlag.FALSE,
    }));
    if (created.length > 0) await variants.create(tx, created);
  });
}

const shelfOf = (variantId: string) =>
  suite.kit.query(
    `SELECT v."trackInventory", l."stockOnHand", l."stockAllocated"
       FROM product_variant v JOIN stock_level l ON l."productVariantId" = v.id
      WHERE v.id = $1 AND v."deletedAt" IS NULL`,
    [rawId(variantId)],
  );

describe("a variant changes its option groups through Vendure's own services", () => {
  it.each(CHANGES)('keeps its id, price, SKU, stock and counting: $title', async (change) => {
    await suite.kit.asOwner(suite.fixtures.a);
    const made = await suite.kit.createProduct({
      title: change.title,
      price: PRODUCT_PRICE,
      optionGroups: change.from,
    });
    const before = made.variants[0];
    if (before === undefined) throw new Error('the product has no variant');
    await suite.kit.query('UPDATE product_variant_price SET price = $2 WHERE "variantId" = $1', [
      rawId(before.id),
      KEPT_PRICE,
    ]);
    await suite.kit.query('UPDATE product_variant SET sku = $2 WHERE id = $1', [rawId(before.id), `KEPT-${made.id}`]);
    await stock.countVariant(rawId(before.id), LEFT);
    const shelf = await shelfOf(before.id);

    await changeOptions(made, change);

    const { catalogProduct } = await suite.kit.gql<{ catalogProduct: ProductResult }>(PRODUCT, { id: made.id });
    const kept = catalogProduct.variants.find(({ id }) => id === before.id);
    expect(catalogProduct.optionGroups.map(({ name }) => name)).toEqual(change.to.map(({ name }) => name));
    expect(kept).toMatchObject({ price: KEPT_PRICE, sku: `KEPT-${made.id}`, optionValues: change.kept });
    expect(shelf).toEqual([{ trackInventory: 'TRUE', stockOnHand: LEFT + 3, stockAllocated: 3 }]);
    expect(await shelfOf(before.id)).toEqual(shelf);
    const others = catalogProduct.variants.filter(({ id }) => id !== before.id);
    expect(others.map(({ optionValues }) => optionValues)).toEqual(expect.arrayContaining([...change.added]));
    expect(others).toHaveLength(change.added.length);
  });
});

import { CatalogProductCommands } from '@cod/plugin-catalog';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES } from '@cod/shared';
import { failureOf, PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN, rawTestId } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PackOptionsConvergeService } from '../../index';
import { choiceIds, PackOptionsKit, scopeOf, variantOf } from './pack-options-kit';
import { outboxSettled, PACK, packInput, packsSuite, type ProductResult, UPDATE_PRODUCT } from './packs-kit';

const suite = packsSuite({ plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const packs = new PackOptionsKit(suite);
const SET_STATUS = `mutation ($id: ID!, $status: CatalogProductStatus!) {
  setCatalogProductStatus(id: $id, status: $status) { id }
}`;

describe('when the options of a pack are written and cleared (D6711, D6713)', () => {
  let shirt: ProductResult;
  let cap: ProductResult;
  let pack: ProductResult;
  let red: string;
  let blue: string;

  beforeEach(async () => {
    ({ shirt, cap, pack, red, blue } = await packs.shirtCapAndPack());
  });

  it('pinning blue instead of red at the same price is stored', async () => {
    // Arrange
    const pinning = (variantId: string) =>
      packInput([], {
        components: [
          { productId: shirt.id, variantId, quantity: 1 },
          { productId: cap.id, quantity: 1 },
        ],
      });
    await packs.save(pack, pinning(red));

    // Act
    await packs.save(pack, pinning(blue));

    // Assert
    expect(choiceIds((await packs.positionsOf(pack))[0])).toEqual([rawTestId(blue)]);
  });

  it('a draft product clears the rows, tells the storefront once, and coming back restores them', async () => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));
    await outboxSettled(suite.kit);
    const rows = await packs.optionRows(pack);
    const toldBefore = await packs.packChanges(pack);

    // Act
    await suite.kit.gql(SET_STATUS, { id: cap.id, status: 'draft' });
    await outboxSettled(suite.kit);
    const whileDraft = { rows: await packs.optionRows(pack), positions: await packs.positionsOf(pack) };
    await suite.kit.gql(UPDATE_PRODUCT, { id: cap.id, input: { label: 'Still a draft' } });
    await outboxSettled(suite.kit);
    const toldWhileDraft = await packs.packChanges(pack);
    await suite.kit.gql(SET_STATUS, { id: cap.id, status: 'active' });
    await outboxSettled(suite.kit);

    // Assert
    expect(whileDraft).toEqual({ rows: [], positions: [] });
    expect(toldWhileDraft - toldBefore).toBe(1);
    expect(await packs.optionRows(pack)).toEqual(rows);
    expect(await packs.packChanges(pack)).toBe(toldWhileDraft + 1);
  });

  it('a save that ends stale leaves no option and tells the storefront once', async () => {
    // Arrange
    const other = await suite.kit.createProduct({ title: 'Scarf', price: 500, status: 'draft' });
    await packs.save(pack, packInput([shirt.id, cap.id]));
    await outboxSettled(suite.kit);
    const toldBefore = await packs.packChanges(pack);

    // Act
    await packs.save(pack, packInput([shirt.id, other.id]));
    await packs.save(pack, packInput([shirt.id, other.id]));
    await outboxSettled(suite.kit);

    // Assert
    expect(await packs.optionRows(pack)).toEqual([]);
    expect(await packs.packChanges(pack)).toBe(toldBefore + 1);
  });

  it('the pack product stops being a pack: no row stays', async () => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));
    await suite.kit.query('UPDATE product SET "customFieldsType" = $1 WHERE id = $2', ['physical', rawTestId(pack.id)]);

    // Act
    await suite.kit.gql(UPDATE_PRODUCT, { id: pack.id, input: { label: 'Now physical' } });
    await outboxSettled(suite.kit);

    // Assert
    expect(await packs.optionRows(pack)).toEqual([]);
  });

  it('a deleted pack product leaves no row', async () => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));

    // Act
    await suite.kit.gql('mutation ($id: ID!) { deleteCatalogProduct(id: $id) }', { id: pack.id });

    // Assert
    expect(await packs.optionRows(pack)).toEqual([]);
  });

  it('the converge step run twice changes nothing the second time', async () => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));
    await outboxSettled(suite.kit);
    const rows = await packs.optionRows(pack);
    await suite.kit.query('DELETE FROM catalog_pack_option WHERE "packProductId" = $1', [Number(rawTestId(pack.id))]);
    const converging = suite.kit.app.get(PackOptionsConvergeService);
    const ctx = await packs.contextOn(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);

    // Act
    await converging.convergeAll(ctx);
    await outboxSettled(suite.kit);
    const afterFirst = { rows: await packs.optionRows(pack), told: await packs.packChanges(pack) };
    await converging.convergeAll(ctx);
    await outboxSettled(suite.kit);

    // Assert
    expect(afterFirst.rows).toEqual(rows);
    expect({ rows: await packs.optionRows(pack), told: await packs.packChanges(pack) }).toEqual(afterFirst);
  });
});

describe('the packs of a suspended business (D6724)', () => {
  it('are filled by the converge step, and answer at once when the business is back', async () => {
    // Arrange
    const { b } = suite.fixtures;
    const setBusiness = (status: string) =>
      suite.kit.query('UPDATE business SET status = $1 WHERE id = $2', [status, b.businessId]);
    await suite.kit.asOwner(b);
    const mug = await suite.kit.createProduct({ title: 'Mug', price: 700 });
    const tray = await suite.kit.createProduct({ title: 'Tray', price: 900 });
    const pack = await suite.kit.createPackProduct();
    const input = packInput([mug.id, tray.id]);
    await packs.save(pack, input);
    await outboxSettled(suite.kit);
    await suite.kit.query('DELETE FROM catalog_pack_option WHERE "packProductId" = $1', [Number(rawTestId(pack.id))]);
    const platform = await packs.contextOn(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await setBusiness('suspended');

    // Act
    await suite.kit.app.get(PackOptionsConvergeService).convergeAll(platform);
    const memberSave = await failureOf(packs.save(pack, input));
    const ordinary = suite.kit.app.get(CatalogProductCommands).storeContext(scopeOf(b, b.stores[0]));
    await expect(ordinary).rejects.toMatchObject({ code: CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND });
    await setBusiness('active');
    const variantId = variantOf(pack);
    const positions = (await packs.optionsOf([variantId], b)).get(rawTestId(variantId));

    // Assert
    expect(memberSave.codes).toContain('FORBIDDEN');
    expect(positions?.map(choiceIds)).toEqual([[rawTestId(variantOf(mug))], [rawTestId(variantOf(tray))]]);
  });
});

describe('the options of a pack with sizes (D6725)', () => {
  const SIZES = { packVariantMode: 'shared_option', packSharedOption: 'Size' };
  let shirt: ProductResult;
  let trousers: ProductResult;
  let pack: ProductResult;

  beforeEach(async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    const optionGroups = [{ name: 'Size', values: ['S', 'M'] }];
    shirt = await suite.kit.createProduct({ title: 'Shirt', price: 1500, optionGroups });
    trousers = await suite.kit.createProduct({ title: 'Trousers', price: 2000, optionGroups });
    pack = await suite.kit.createPackProduct();
    await packs.save(pack, packInput([shirt.id, trousers.id], SIZES));
  });

  it('each size of the pack allows the variants of that size only', async () => {
    // Arrange
    const sized = await packs.fresh(pack);
    const [small, medium] = ['S', 'M'].map((value) => variantOf(sized, value)) as [string, string];

    // Act
    const options = await packs.optionsOf([small, medium]);

    // Assert
    const idsOf = (variantId: string) => (options.get(rawTestId(variantId)) ?? []).map(choiceIds);
    expect(idsOf(small)).toEqual([[rawTestId(variantOf(shirt, 'S'))], [rawTestId(variantOf(trousers, 'S'))]]);
    expect(idsOf(medium)).toEqual([[rawTestId(variantOf(shirt, 'M'))], [rawTestId(variantOf(trousers, 'M'))]]);
  });

  it('from one size for all to a choice per product leaves no old row', async () => {
    // Act
    await packs.save(pack, packInput([shirt.id, trousers.id]));

    // Assert
    const variantId = Number(rawTestId(variantOf(await packs.fresh(pack))));
    expect(await packs.optionRows(pack)).toMatchObject([
      { packVariantId: variantId, variantId: null },
      { packVariantId: variantId, variantId: null },
    ]);
  });

  it('a renamed size changes no option until the pack is recomputed, and then only by id or off sale', async () => {
    // Arrange
    await outboxSettled(suite.kit);
    const rows = await packs.optionRows(pack);
    const small = Number(rawTestId(variantOf(await packs.fresh(pack), 'S')));
    const rename = (from: string, to: string) =>
      suite.kit.query(
        `UPDATE product_option_translation SET name = $3
          WHERE name = $2 AND "baseId" IN (SELECT "productOptionId" FROM product_variant_options_product_option
            WHERE "productVariantId" = ANY($1::int[]))`,
        [shirt.variants.map((variant) => Number(rawTestId(variant.id))), from, to],
      );
    const recompute = async () => {
      await suite.kit.gql(UPDATE_PRODUCT, { id: trousers.id, input: { label: 'Touched' } });
      await outboxSettled(suite.kit);
    };

    // Act
    await rename('M', 'Medium');
    const beforeRecompute = await packs.optionRows(pack);
    await recompute();
    const withoutMedium = await packs.optionRows(pack);
    await rename('S', 'Small');
    await recompute();

    // Assert
    expect(beforeRecompute).toEqual(rows);
    expect(withoutMedium).toEqual(rows.filter((row) => row.packVariantId === small));
    expect(await packs.optionRows(pack)).toEqual([]);
    expect(await suite.kit.gql(PACK, { id: pack.id })).toMatchObject({ catalogPack: { status: 'stale' } });
  });
});

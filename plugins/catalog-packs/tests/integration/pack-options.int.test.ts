import { PackOptionsReader } from '@cod/plugin-catalog';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { rawTestId } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { choiceIds, PackOptionsKit, scopeOf, variantOf } from './pack-options-kit';
import { outboxSettled, packInput, packsSuite, type ProductResult, UPDATE_PRODUCT } from './packs-kit';

const suite = packsSuite({ plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const packs = new PackOptionsKit(suite);

describe('what a pack allows, by id (D6711 to D6713)', () => {
  let shirt: ProductResult;
  let cap: ProductResult;
  let pack: ProductResult;
  let red: string;
  let blue: string;

  beforeEach(async () => {
    ({ shirt, cap, pack, red, blue } = await packs.shirtCapAndPack());
  });

  it('a saved pack answers its options by id', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, quantity: 1 },
      { productId: cap.id, variantId: variantOf(cap), quantity: 2 },
    ];

    // Act
    await packs.save(pack, packInput([], { components }));

    // Assert
    expect(await packs.positionsOf(pack)).toEqual([
      {
        position: 0,
        productId: rawTestId(shirt.id),
        quantity: 1,
        isOpen: true,
        choices: [red, blue].map((id) => ({ variantId: rawTestId(id), listPrice: 2000 })),
      },
      {
        position: 1,
        productId: rawTestId(cap.id),
        quantity: 2,
        isOpen: false,
        choices: [{ variantId: rawTestId(variantOf(cap)), listPrice: 500 }],
      },
    ]);
  });

  it('a new colour is offered, and a hidden or deleted one gone, at once, with no recompute', async () => {
    // Arrange
    const optionGroups = [{ name: 'Color', values: ['Red', 'Blue', 'Green'] }];
    const scarf = await suite.kit.createProduct({ title: 'Scarf', price: 900, optionGroups });
    const [redScarf, blueScarf, greenScarf] = ['Red', 'Blue', 'Green'].map((value) => variantOf(scarf, value)) as [
      string,
      string,
      string,
    ];
    const change = (variantId: string, columns: string) =>
      suite.kit.query(`UPDATE product_variant SET ${columns} WHERE id = $1`, [Number(rawTestId(variantId))]);
    await change(greenScarf, '"deletedAt" = now()');
    await packs.save(pack, packInput([scarf.id, cap.id]));
    await outboxSettled(suite.kit);
    const stored = { rows: await packs.optionRows(pack), told: await packs.packChanges(pack) };

    // Act
    await change(greenScarf, '"deletedAt" = NULL');
    const withGreen = choiceIds((await packs.positionsOf(pack))[0]);
    await change(redScarf, '"customFieldsIshidden" = true');
    const withoutRed = choiceIds((await packs.positionsOf(pack))[0]);
    await change(blueScarf, '"deletedAt" = now()');
    const withoutBlue = choiceIds((await packs.positionsOf(pack))[0]);

    // Assert
    expect(withGreen).toEqual([redScarf, blueScarf, greenScarf].map(rawTestId));
    expect(withoutRed).toEqual([blueScarf, greenScarf].map(rawTestId));
    expect(withoutBlue).toEqual([rawTestId(greenScarf)]);
    expect({ rows: await packs.optionRows(pack), told: await packs.packChanges(pack) }).toEqual(stored);
  });

  it.each([
    ['a draft', 'enabled = false'],
    ['deleted', '"deletedAt" = now()'],
  ])('a product that is %s takes the pack off at once, before its rows are cleared', async (_state, columns) => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));
    await outboxSettled(suite.kit);
    const rows = await packs.optionRows(pack);

    // Act
    await suite.kit.query(`UPDATE product SET ${columns} WHERE id = $1`, [Number(rawTestId(cap.id))]);

    // Assert
    expect(await packs.positionsOf(pack)).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(await packs.optionRows(pack)).toEqual(rows);
  });

  it('a pinned variant may be hidden, and a disabled one makes the pack not available', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: red, quantity: 1 },
      { productId: cap.id, quantity: 1 },
    ];
    await packs.save(pack, packInput([], { components }));
    await suite.kit.gql(UPDATE_PRODUCT, { id: shirt.id, input: { variants: [{ id: red, isHidden: true }] } });

    // Act
    const whileHidden = await packs.positionsOf(pack);
    await suite.kit.query('UPDATE product_variant SET enabled = false WHERE id = $1', [Number(rawTestId(red))]);
    const whileDisabled = await packs.positionsOf(pack);

    // Assert
    expect(choiceIds(whileHidden[0])).toEqual([rawTestId(red)]);
    expect(whileDisabled).toEqual([]);
  });

  it('a pinned red shirt leaves red among the choices of an open shirt', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: red, quantity: 1 },
      { productId: shirt.id, quantity: 1 },
    ];

    // Act
    await packs.save(pack, packInput([], { components }));

    // Assert
    const [pinned, open] = await packs.positionsOf(pack);
    expect(pinned?.choices).toMatchObject([{ variantId: rawTestId(red) }]);
    expect(open?.choices).toMatchObject([{ variantId: rawTestId(red) }, { variantId: rawTestId(blue) }]);
  });

  it('a pack never composed answers an empty list, and a product that is no pack is not in the answer', async () => {
    // Act
    const options = await packs.optionsOf([variantOf(pack), variantOf(cap), red]);

    // Assert
    expect([...options]).toEqual([[rawTestId(variantOf(pack)), []]]);
  });

  it('names the packs holding a product, whether pinned or open, each once, and which are sold out', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: blue, quantity: 1 },
      { productId: shirt.id, quantity: 1 },
      { productId: cap.id, variantId: variantOf(cap), quantity: 1 },
    ];
    await packs.save(pack, packInput([], { components }));
    const onlyRed = await suite.kit.createPackProduct('Only red');
    await packs.save(
      onlyRed,
      packInput([], {
        components: [
          { productId: shirt.id, variantId: red, quantity: 1 },
          { productId: cap.id, quantity: 1 },
        ],
      }),
    );
    const redVariant = [Number(rawTestId(red))];
    await suite.kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, redVariant);
    await suite.kit.query('DELETE FROM stock_level WHERE "productVariantId" = $1', redVariant);

    // Act
    const [ofShirt, ofPack] = [await packs.packsHolding(shirt), await packs.packsHolding(pack)];

    // Assert
    expect(ofShirt).toEqual([
      { productId: rawTestId(pack.id), soldOut: false },
      { productId: rawTestId(onlyRed.id), soldOut: true },
    ]);
    expect(ofPack).toEqual([]);
    expect([await packs.isHeld(shirt), await packs.isHeld(pack)]).toEqual([true, false]);
  });

  it("business B, and A's other store, read nothing of A's packs", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    await packs.save(pack, packInput([shirt.id, cap.id]));
    const variantId = variantOf(pack);

    // Act
    const byB = await packs.optionsOf([variantId], b);
    const byOtherStore = await packs.optionsOf([variantId], a, a.stores[1]);
    const holdingByB = await packs.packsHolding(shirt, b);

    // Assert
    expect([byB.size, byOtherStore.size]).toEqual([0, 0]);
    expect(holdingByB).toEqual([]);
    expect(await packs.isHeld(shirt, b)).toBe(false);
    expect(await packs.packsHolding(shirt)).toHaveLength(1);
  });

  it("refuses A's scope on a context of B's channel", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const ctx = await packs.contextOn(b.stores[0].channelToken);

    // Act
    const reading = suite.kit.app.get(PackOptionsReader).of(ctx, scopeOf(a, a.stores[0]), []);

    // Assert
    await expect(reading).rejects.toThrow();
  });
});

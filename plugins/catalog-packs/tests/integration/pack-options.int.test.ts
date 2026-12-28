import { type HoldingPack, PackOptionsReader } from '@cod/plugin-catalog';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { rawTestId } from '@cod/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { choiceIds, PackOptionsKit, scopeOf, variantOf } from './pack-options-kit';
import { packInput, packsSuite, type ProductResult, UPDATE_PRODUCT } from './packs-kit';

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
        choices: [red, blue].map((id) => ({ variantId: rawTestId(id), unitsNeeded: 1, listPrice: 2000 })),
      },
      {
        position: 1,
        productId: rawTestId(cap.id),
        quantity: 2,
        isOpen: false,
        choices: [{ variantId: rawTestId(variantOf(cap)), unitsNeeded: 2, listPrice: 500 }],
      },
    ]);
  });

  it('a new colour is offered, and a hidden or deleted one gone, at once, with no recompute', async () => {
    // Arrange
    await packs.save(pack, packInput([shirt.id, cap.id]));
    const rows = await packs.optionRows(pack);
    const recolour = (values: string[]) =>
      suite.kit.gql(UPDATE_PRODUCT, { id: shirt.id, input: { optionGroups: [{ name: 'Color', values }] } });

    // Act
    await recolour(['Red', 'Blue', 'Green']);
    const green = variantOf(await packs.fresh(shirt), 'Green');
    const withGreen = choiceIds((await packs.positionsOf(pack))[0]);
    await suite.kit.gql(UPDATE_PRODUCT, { id: shirt.id, input: { variants: [{ id: red, isHidden: true }] } });
    const withoutRed = choiceIds((await packs.positionsOf(pack))[0]);
    await recolour(['Red', 'Green']);
    const withoutBlue = choiceIds((await packs.positionsOf(pack))[0]);

    // Assert
    expect(withGreen).toEqual([red, blue, green].map(rawTestId));
    expect(withoutRed).toEqual([blue, green].map(rawTestId));
    expect(withoutBlue).toEqual([rawTestId(green)]);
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

  it('pinned red ×1 and an open shirt ×1: red needs 2 units, blue 1', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: red, quantity: 1 },
      { productId: shirt.id, quantity: 1 },
    ];

    // Act
    await packs.save(pack, packInput([], { components }));

    // Assert
    const [pinned, open] = await packs.positionsOf(pack);
    expect(pinned?.choices).toMatchObject([{ variantId: rawTestId(red), unitsNeeded: 1 }]);
    expect(open?.choices).toMatchObject([
      { variantId: rawTestId(red), unitsNeeded: 2 },
      { variantId: rawTestId(blue), unitsNeeded: 1 },
    ]);
  });

  it('two open positions of one product each count their own units and the pinned ones, not each other', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: red, quantity: 1 },
      { productId: shirt.id, quantity: 2 },
      { productId: shirt.id, quantity: 3 },
    ];

    // Act
    await packs.save(pack, packInput([], { components }));

    // Assert
    const [, first, second] = await packs.positionsOf(pack);
    expect(first?.choices.map((choice) => choice.unitsNeeded)).toEqual([3, 2]);
    expect(second?.choices.map((choice) => choice.unitsNeeded)).toEqual([4, 3]);
  });

  it('a pack never composed answers an empty list, and a product that is no pack is not in the answer', async () => {
    // Act
    const options = await packs.optionsOf([variantOf(pack), variantOf(cap), red]);

    // Assert
    expect([...options]).toEqual([[rawTestId(variantOf(pack)), []]]);
  });

  it('names the packs a variant can go into, whether pinned or open, each once', async () => {
    // Arrange
    const components = [
      { productId: shirt.id, variantId: red, quantity: 1 },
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
    const holding = (product: ProductResult): HoldingPack => ({
      packVariantId: rawTestId(variantOf(product)),
      productId: rawTestId(product.id),
    });

    // Act
    const [ofRed, ofBlue] = [await packs.packsHolding(red), await packs.packsHolding(blue)];

    // Assert
    expect(ofRed).toEqual([holding(pack), holding(onlyRed)]);
    expect(ofBlue).toEqual([holding(pack)]);
  });

  it("business B, and A's other store, read nothing of A's packs", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    await packs.save(pack, packInput([shirt.id, cap.id]));
    const variantId = variantOf(pack);

    // Act
    const byB = await packs.optionsOf([variantId], b);
    const byOtherStore = await packs.optionsOf([variantId], a, a.stores[1]);
    const holdingByB = await packs.packsHolding(red, b);

    // Assert
    expect([byB.size, byOtherStore.size]).toEqual([0, 0]);
    expect(holdingByB).toEqual([]);
    expect(await packs.packsHolding(red)).toHaveLength(1);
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

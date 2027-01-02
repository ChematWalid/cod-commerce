import { describe, expect, it } from 'vitest';
import { contentsOf, storedItemOf } from '../../domain/order-goods';
import { type ItemWithComponents, orderUnitsOf, refusedCountOf } from '../../domain/order-units';
import { stockLinesOf } from '../../domain/stock-lines';
import { stockUnitsOf } from '../../domain/stock-units';

const shirt: ItemWithComponents = {
  id: '500',
  productId: '71',
  variantId: '31',
  quantity: 1,
  acceptedQuantity: null,
  totalPrice: 2_000,
  components: [],
};
const pack: ItemWithComponents = {
  id: '501',
  productId: '90',
  variantId: '900',
  quantity: 2,
  acceptedQuantity: null,
  totalPrice: 4_800,
  components: [
    { id: '601', productId: '71', variantId: '31', quantity: 2, acceptedQuantity: 1, shareTotal: 3_200 },
    { id: '602', productId: '72', variantId: '41', quantity: 4, acceptedQuantity: null, shareTotal: 1_600 },
  ],
};

describe('orderUnitsOf (D6710)', () => {
  it('answers the products of a pack instead of the pack, each unit under an id of its own', () => {
    const ofShirt = { productId: '71', variantId: '31' };
    expect(orderUnitsOf([shirt, pack])).toEqual([
      { ...ofShirt, id: '500', itemId: '500', componentId: null, quantity: 1, acceptedQuantity: null, total: 2_000 },
      { ...ofShirt, id: '601', itemId: '501', componentId: '601', quantity: 2, acceptedQuantity: 1, total: 3_200 },
      {
        ...{ id: '602', itemId: '501', componentId: '602', productId: '72', variantId: '41' },
        ...{ quantity: 4, acceptedQuantity: null, total: 1_600 },
      },
    ]);
  });

  it('answers a pack from before as its own line', () => {
    expect(orderUnitsOf([{ ...pack, components: [] }])).toMatchObject([
      { id: '501', componentId: null, variantId: '900' },
    ]);
  });

  it("answers the units Vendure's lines hold, the pack's own line aside", () => {
    const items = [shirt, pack];
    const ownLines = items.map(({ variantId, quantity }) => ({ productVariantId: variantId, quantity }));
    const contentLines = stockLinesOf(pack.components).map(({ variantId, quantity }) => ({
      productVariantId: variantId,
      quantity,
    }));

    const held = new Map(stockUnitsOf({ lines: [...ownLines, ...contentLines] }));
    held.delete(pack.variantId);

    const units = orderUnitsOf(items).map(({ variantId, quantity }) => ({ productVariantId: variantId, quantity }));
    expect(stockUnitsOf({ lines: units })).toEqual(held);
  });
});

describe('the units a buyer refused', () => {
  const partlyKept = { ...shirt, quantity: 3, acceptedQuantity: 1 };

  it('are counted over the lines and the products of packs', () => {
    expect(refusedCountOf([shirt])).toBe(0);
    expect(refusedCountOf([partlyKept, pack])).toBe(3);
  });

  it('stand beside the ordered quantity of a line and of a pack product, and nowhere else', () => {
    const line = {
      ...{ offerIds: [], unitPrice: 2_000, originalUnitPrice: null },
      ...{ giftOfferId: null, addonOfferId: null, parentVariantId: null },
      kind: 'cart' as const,
    };

    const [whole, partly, packed] = [shirt, partlyKept, pack].map((item) => storedItemOf({ ...line, ...item }));

    expect(whole).not.toHaveProperty('refusedQuantity');
    expect(partly).toMatchObject({ quantity: 3, refusedQuantity: 2 });
    expect(packed).not.toHaveProperty('refusedQuantity');
    expect(packed?.packed).toEqual([
      { variantId: '31', productId: '71', quantity: 1, shareTotal: 3_200, refusedQuantity: 1 },
      { variantId: '41', productId: '72', quantity: 2, shareTotal: 1_600 },
    ]);
  });
});

describe('contentsOf', () => {
  it('gives back what is in one pack of the line', () => {
    expect(contentsOf(pack)).toEqual([
      { variantId: '31', quantity: 1 },
      { variantId: '41', quantity: 2 },
    ]);
  });

  it('is null for a line without recorded products', () => {
    expect(contentsOf(shirt)).toBeNull();
  });
});

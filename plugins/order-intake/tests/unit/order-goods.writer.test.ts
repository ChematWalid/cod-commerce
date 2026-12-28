import { describe, expect, it } from 'vitest';
import { OrderGoodsWriter } from '../../application/order-goods.writer';
import { OrderBuildRefusedError } from '../../domain/errors';
import type { GoodsLine, NewCodOrderItemComponent, OrderGoods, PackedProduct } from '../../domain/order-goods';
import { SCOPE } from '../support/placement-fixtures';
import { A_CONTEXT } from '../support/recording-ports';

const SHIRT = { productId: '71', listPrice: 2_000 };
const CAP = { productId: '72', listPrice: 1_000 };
const PRODUCTS = new Map<string, PackedProduct>([
  ['31', SHIRT],
  ['32', SHIRT],
  ['41', CAP],
]);

const packOf = (itemId: string, line: Partial<GoodsLine> = {}): GoodsLine => ({
  itemId,
  quantity: 1,
  totalPrice: 2_400,
  contents: [
    { variantId: '31', quantity: 1 },
    { variantId: '41', quantity: 1 },
  ],
  ...line,
});
const goodsOf = (...lines: GoodsLine[]): OrderGoods => ({ scope: SCOPE, orderId: '21', lines });

async function written(goods: OrderGoods, products = PRODUCTS) {
  const steps: string[] = [];
  const rows: NewCodOrderItemComponent[] = [];
  const held: unknown[] = [];
  const writer = new OrderGoodsWriter({
    products: { of: () => Promise.resolve(products) },
    components: {
      insert: (_ctx, components) => {
        steps.push('rows');
        rows.push(...components);
        return Promise.resolve();
      },
    },
  });
  const failure = await writer
    .write(A_CONTEXT, goods, {
      setContents: (_ctx, orderId, contents) => {
        steps.push(`vendure:${orderId}`);
        held.push(...contents);
        return Promise.resolve();
      },
    })
    .catch((error: unknown) => error);
  return { steps, rows, held, failure };
}

describe('OrderGoodsWriter (D6705, D6706, D6708, D6728)', () => {
  it('records each product of a pack with its units, its list price and its share', async () => {
    const { rows } = await written(goodsOf(packOf('501')));

    const row = { businessId: SCOPE.businessId, storeId: SCOPE.storeId, itemId: '501', quantity: 1 };
    expect(rows).toEqual([
      { ...row, variantId: '31', ...SHIRT, shareTotal: 1_600 },
      { ...row, variantId: '41', ...CAP, shareTotal: 800 },
    ]);
  });

  it('weighs a share by the units of the product, for the whole line', async () => {
    const contents = [
      { variantId: '31', quantity: 1 },
      { variantId: '41', quantity: 2 },
    ];

    const { rows } = await written(goodsOf(packOf('501', { quantity: 3, totalPrice: 100, contents })));

    expect(rows.map(({ quantity, shareTotal }) => [quantity, shareTotal])).toEqual([
      [3, 50],
      [6, 50],
    ]);
  });

  it('records a gifted pack with shares of nothing and its real list prices', async () => {
    const { rows } = await written(goodsOf(packOf('501', { totalPrice: 0 })));

    expect(rows.map(({ listPrice, shareTotal }) => [listPrice, shareTotal])).toEqual([
      [2_000, 0],
      [1_000, 0],
    ]);
  });

  it('holds one line per variant over all packs, by ascending id, before it saves the rows', async () => {
    const blue = packOf('502', {
      quantity: 2,
      contents: [
        { variantId: '32', quantity: 1 },
        { variantId: '41', quantity: 1 },
      ],
    });

    const { steps, held } = await written(goodsOf(blue, packOf('501')));

    expect(held).toEqual([
      { variantId: '31', quantity: 1 },
      { variantId: '32', quantity: 2 },
      { variantId: '41', quantity: 3 },
    ]);
    expect(steps).toEqual(['vendure:21', 'rows']);
  });

  it('records nothing of a line that is no pack', async () => {
    const { rows, held } = await written(goodsOf(packOf('501', { contents: null })));

    expect([rows, held]).toEqual([[], []]);
  });

  it('refuses a pack whose product is gone, and writes nothing', async () => {
    const { steps, failure } = await written(goodsOf(packOf('501')), new Map([['31', SHIRT]]));

    expect(failure).toBeInstanceOf(OrderBuildRefusedError);
    expect(steps).toEqual([]);
  });
});

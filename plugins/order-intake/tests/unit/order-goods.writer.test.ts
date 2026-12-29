import { describe, expect, it } from 'vitest';
import { OrderGoodsWriter } from '../../application/order-goods.writer';
import { OrderBuildRefusedError } from '../../domain/errors';
import { recordedContentsOf } from '../../domain/order-goods';
import type {
  GoodsLine,
  NewCodOrderItemComponent,
  OrderGoods,
  PackedProduct,
  RecordedContents,
} from '../../domain/order-goods';
import { SCOPE } from '../support/placement-fixtures';
import { A_CONTEXT } from '../support/recording-ports';

const PACK = '90';
const SHIRT = { productId: '71', listPrice: 2_000 };
const CAP = { productId: '72', listPrice: 1_000 };
const PRODUCTS = new Map<string, PackedProduct>([
  ['31', SHIRT],
  ['32', SHIRT],
  ['41', CAP],
]);

const packOf = (itemId: string, line: Partial<GoodsLine> = {}): GoodsLine => ({
  itemId,
  variantId: PACK,
  quantity: 1,
  totalPrice: 2_400,
  contents: [
    { variantId: '31', quantity: 1 },
    { variantId: '41', quantity: 1 },
  ],
  ...line,
});
const recordedAt = (contents: GoodsLine['contents'], ...products: [string, PackedProduct][]): RecordedContents => ({
  variantId: PACK,
  contents: contents ?? [],
  products: new Map(products),
});
const goodsOf = (...lines: GoodsLine[]): OrderGoods => ({ scope: SCOPE, orderId: '21', lines, recorded: [] });

async function written(goods: OrderGoods, products = PRODUCTS) {
  const steps: string[] = [];
  const rows: NewCodOrderItemComponent[] = [];
  const held: unknown[] = [];
  const asked: string[] = [];
  const writer = new OrderGoodsWriter({
    products: {
      of: (_ctx, variantIds) => {
        asked.push(...variantIds);
        return Promise.resolve(products);
      },
    },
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
  return { steps, rows, held, asked, failure };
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

  describe('of an order that already has packs (D6706, D6716)', () => {
    const line = packOf('501');
    const [shirtThen, capThen] = [
      { productId: '71', listPrice: 500 },
      { productId: '72', listPrice: 1_500 },
    ];
    const recorded = [recordedAt(line.contents, ['31', shirtThen], ['41', capThen])];

    it('splits by the list prices of the day its contents were recorded, also when it was free then', async () => {
      const { rows, asked } = await written({ ...goodsOf(line), recorded });

      expect(rows.map(({ listPrice, shareTotal }) => [listPrice, shareTotal])).toEqual([
        [500, 600],
        [1_500, 1_800],
      ]);
      expect(asked).toEqual([]);
    });

    it('keeps them for a product the store no longer lists', async () => {
      const { rows, failure } = await written({ ...goodsOf(line), recorded }, new Map());

      expect(failure).toBeUndefined();
      expect(rows.map(({ productId }) => productId)).toEqual(['71', '72']);
    });

    it('takes the prices of today for contents that are new to the order', async () => {
      const blue = packOf('502', { contents: [{ variantId: '32', quantity: 1 }] });

      const { rows, asked } = await written({ ...goodsOf(line, blue), recorded });

      expect(rows.map(({ variantId, listPrice }) => [variantId, listPrice])).toEqual([
        ['31', 500],
        ['41', 1_500],
        ['32', 2_000],
      ]);
      expect(asked).toEqual(['32']);
    });

    it('reads the recorded contents back from the rows, for one pack', () => {
      const row = { ...shirtThen, variantId: '31', quantity: 6 };

      expect(recordedContentsOf([{ variantId: PACK, quantity: 3, components: [row] }])).toEqual([
        recordedAt([{ variantId: '31', quantity: 2 }], ['31', shirtThen]),
      ]);
      expect(recordedContentsOf([{ variantId: PACK, quantity: 3, components: [] }])).toEqual([]);
    });
  });

  it('refuses a pack whose product is gone, and writes nothing', async () => {
    const { steps, failure } = await written(goodsOf(packOf('501')), new Map([['31', SHIRT]]));

    expect(failure).toBeInstanceOf(OrderBuildRefusedError);
    expect(steps).toEqual([]);
  });
});

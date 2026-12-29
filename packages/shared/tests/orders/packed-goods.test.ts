import { describe, expect, it } from 'vitest';
import { goodsToPackOf, linesAndPackedGoodsOf } from '../../src/orders/packed-goods';

const [shirt, cap] = [{ variantId: '3' }, { variantId: '4' }];
const pack = { variantId: '9', components: [shirt, cap] };
const mug = { variantId: '5', components: [] };

describe('the goods of order lines', () => {
  it('names each line and, after it, the products packed in it', () => {
    expect(linesAndPackedGoodsOf([pack, mug])).toEqual([pack, shirt, cap, mug]);
  });

  it('packs the products of a pack instead of the pack, and any other line as itself', () => {
    expect([pack, mug].flatMap(goodsToPackOf)).toEqual([shirt, cap, mug]);
  });
});

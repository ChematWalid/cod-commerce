import type { CartLineFacts } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { TokenCartLine } from '../../domain/intake';
import { goodsLinesOf, placedLinesOf } from '../../domain/placed-lines';
import { aVerifiedToken } from '../support/intake-fixtures';

const RED = [{ variantId: '31', quantity: 1 }];
const BLUE = [{ variantId: '32', quantity: 1 }];
const ADDON = { offerId: '63', parentVariantId: '90' };

const inCart = (contents: CartLineFacts['contents'], quantity = 1): CartLineFacts => ({
  variantId: '90',
  quantity,
  contents,
});
const priced = (line: Partial<TokenCartLine> = {}): TokenCartLine => ({
  variantId: '90',
  quantity: 1,
  unitPrice: 2_400,
  originalPrice: 2_400,
  offerIds: [],
  ...line,
});
function countedIds(): () => string {
  let last = 500;
  return () => String((last += 1));
}

describe('the lines of a placement', () => {
  it('splits a priced line of two contents, each part under an id of its own', () => {
    const token = aVerifiedToken({ lines: [priced({ quantity: 3 })] });

    const { cart } = placedLinesOf(token, [inCart(RED, 2), inCart(BLUE)], countedIds());

    expect(cart).toEqual([
      { ...priced({ quantity: 2 }), itemId: '501', totalPrice: 4_800, contents: RED },
      { ...priced({ quantity: 1 }), itemId: '502', totalPrice: 2_400, contents: BLUE },
    ]);
  });

  it('gives the gifted pack the contents that are left', () => {
    const gift = priced({ unitPrice: 0, giftOfferId: '62' });
    const token = aVerifiedToken({ lines: [gift, priced()] });

    const { cart } = placedLinesOf(token, [inCart(RED), inCart(BLUE)], countedIds());

    expect(cart.map(({ giftOfferId, contents }) => [giftOfferId, contents])).toEqual([
      ['62', BLUE],
      [undefined, RED],
    ]);
  });

  it('hands every line on as goods at its whole price, an add-on without contents', () => {
    const addon = { variantId: '9', quantity: 2, unitPrice: 300, offerIds: ['63'], addon: ADDON };
    const token = aVerifiedToken({ lines: [priced({ quantity: 2 })], addons: [addon] });

    const goods = goodsLinesOf(placedLinesOf(token, [inCart(RED, 2)], countedIds()));

    expect(goods).toMatchObject([
      { itemId: '501', quantity: 2, totalPrice: 4_800, contents: RED },
      { itemId: '502', quantity: 2, totalPrice: 600, contents: null },
    ]);
  });
});

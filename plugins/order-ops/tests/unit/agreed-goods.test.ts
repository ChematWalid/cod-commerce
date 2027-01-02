import { describe, expect, it } from 'vitest';
import { agreedGoodsOf } from '../../domain/edit/agreed-goods';
import { anItem } from '../fakes/edit-fakes';

const RED = [{ variantId: '31', quantity: 1 }];
const BLUE = [{ variantId: '32', quantity: 1 }];

describe('agreedGoodsOf', () => {
  it('reads the list price each line was sold at, before its offers', () => {
    const { own } = agreedGoodsOf([anItem('7', 2, 1_350, { originalUnitPrice: 1_500 })], []);

    expect(own).toEqual([{ variantId: '7', quantity: 2, contents: null, productId: '77', agreedPrice: 1_500 }]);
  });

  it('counts a gift with the units bought, at their price', () => {
    const gift = anItem('7', 1, 0, { kind: 'gift', giftOfferId: '501', originalUnitPrice: null });

    const { own } = agreedGoodsOf([gift, anItem('7', 1, 1_500, { originalUnitPrice: null })], []);

    expect(own).toMatchObject([{ variantId: '7', quantity: 2, agreedPrice: 1_500 }]);
  });

  it('keeps each choice of a pack apart', () => {
    const { own } = agreedGoodsOf(
      [anItem('90', 1, 2_400, { contents: RED }), anItem('90', 2, 2_400, { contents: BLUE })],
      [],
    );

    expect(own.map(({ quantity, contents }) => [quantity, contents])).toEqual([
      [1, RED],
      [2, BLUE],
    ]);
  });

  it('keeps an add-on apart at what it costs, and takes none of the merged order', () => {
    const addon = anItem('8', 1, 0, { kind: 'addon', addonOfferId: '601', originalUnitPrice: null });

    const goods = agreedGoodsOf([anItem('7', 1, 2_500), addon], [anItem('7', 1, 2_400), addon]);

    expect(goods).toMatchObject({
      own: [{ variantId: '7', agreedPrice: 2_500 }],
      merged: [{ variantId: '7', agreedPrice: 2_400 }],
      addons: [{ offerId: '601', variantId: '8', productId: '78', agreedPrice: 0 }],
    });
    expect([goods.own.length, goods.merged.length, goods.addons.length]).toEqual([1, 1, 1]);
  });

  it('says nothing of a line whose product was not recorded', () => {
    expect(agreedGoodsOf([anItem('7', 1, 2_500, { productId: null })], [])).toEqual({
      own: [],
      merged: [],
      addons: [],
    });
  });
});

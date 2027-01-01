import type { ReturnRow } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { bodyOf, countOf, resultOf, setDamaged, setMissing, splitTotalsOf } from '../../dashboard/model/split';

const products: ReturnRow['items'] = [
  {
    productId: '1',
    variantId: '10',
    label: 'Tee / M',
    quantity: 3,
    packs: [{ variantId: '90', label: 'Summer pack', quantity: 2 }],
  },
  { productId: null, variantId: '11', label: null, quantity: 1, packs: [] },
];
const [tee] = products;
if (tee === undefined) throw new Error('no product');

describe('a typed count', () => {
  it('is held between nothing and the most there can be, and says when it was', () => {
    expect(countOf('2', 3)).toEqual({ value: 2, clamped: false });
    expect(countOf('9', 3)).toEqual({ value: 3, clamped: true });
    expect(countOf('', 3)).toEqual({ value: 0, clamped: false });
    expect(countOf('02', 3)).toEqual({ value: 2, clamped: false });
  });

  it('reads Arabic-Indic digits', () => {
    expect(countOf('٢', 3)).toEqual({ value: 2, clamped: false });
    expect(countOf('۱۲', 20)).toEqual({ value: 12, clamped: false });
  });

  it.each(['-1', '#3', 'a'])('leaves the field alone, saying nothing, for what is no number: %s', (text) => {
    expect(countOf(text, 3)).toBeNull();
  });

  it.each(['12', '00000123'])('tells apart a number too long for the field: %s', (text) => {
    expect(countOf(text, 3)).toBe('too-long');
  });
});

describe('the live split', () => {
  it('never lets damaged pass what arrived', () => {
    const draft = setMissing(setDamaged({}, tee, 3), tee, 2);

    expect(draft['10']).toEqual({ damaged: 1, missing: 2 });
    expect(setDamaged(draft, tee, 3)['10']).toEqual({ damaged: 1, missing: 2 });
    expect(splitTotalsOf(products, draft)).toEqual({ restock: 1, damaged: 1, missing: 2 });
  });

  it('starts with everything back to stock', () => {
    expect(splitTotalsOf(products, {})).toEqual({ restock: 4, damaged: 0, missing: 0 });
  });

  it('names every variant once in the body, with what arrived, and leaves blank notes out', () => {
    const draft = setMissing(setDamaged({}, tee, 1), tee, 1);

    expect(bodyOf(products, draft, { notes: '  ', locationId: null })).toEqual({
      products: [
        { variantId: '10', totalQuantity: 2, damageQuantity: 1 },
        { variantId: '11', totalQuantity: 1, damageQuantity: 0 },
      ],
    });
    expect(bodyOf(products, {}, { notes: ' torn box ', locationId: null }).notes).toBe('torn box');
  });

  it('names the location staff chose, and none when the goods go back where the parcel left from', () => {
    const at = (locationId: string | null) => bodyOf(products, {}, { notes: '', locationId });

    expect(at('9007199254740905')).toMatchObject({ locationId: '9007199254740905' });
    expect(at(null)).not.toHaveProperty('locationId');
  });
});

describe('a processed return', () => {
  it('names each result line by the item it was, and the packs it came from', () => {
    const result = [{ productId: null, variantId: '11', restockQty: 0, damagedQty: 1, missingQty: 0 }];

    expect(resultOf({ items: products, result })).toEqual([
      { productId: null, variantId: '11', label: null, packs: [], restockQty: 0, damagedQty: 1, missingQty: 0 },
    ]);
    const shirt = [{ productId: '1', variantId: '10', restockQty: 3, damagedQty: 0, missingQty: 0 }];
    expect(resultOf({ items: products, result: shirt })).toMatchObject([
      { label: 'Tee / M', packs: [{ variantId: '90', label: 'Summer pack', quantity: 2 }] },
    ]);
  });

  it('keeps what is awaited, and what staff said arrived', () => {
    const line = { productId: '1', variantId: '10', restockQty: 1, damagedQty: 0, missingQty: 2 };
    const short = { countedAsRefused: 1, paidAwaited: 2 };

    expect(resultOf({ items: products, result: [{ ...line, short }] })).toMatchObject([{ short }]);
    const paidFirst = { paidArrived: 1, paidAwaited: 1, refusedArrived: 0, refusedAwaited: 1 };
    expect(resultOf({ items: products, result: [{ ...line, paidFirst }] })).toMatchObject([{ paidFirst }]);
  });
});

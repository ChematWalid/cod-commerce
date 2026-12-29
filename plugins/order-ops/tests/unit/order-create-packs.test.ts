import type { StorefrontPack } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  formOfOrder,
  type LineDraft,
  mergedLines,
  type PackChoice,
  packedGoodsOf,
  withPackChoice,
} from '../../dashboard/order-create/model/form';
import { packChoiceOf, staffStatesOf } from '../../dashboard/order-create/model/pack-choice';
import { differs } from '../../dashboard/order-create/model/requests';
import { ORDER } from './order-create-fixtures';

const choice = (variantId: string, label: string, soldOut = false) => ({
  ...{ variantId, label, soldOut },
  orderable: !soldOut,
  imagePath: null,
});
const OPTIONS: StorefrontPack = {
  positions: [
    { position: 0, productName: 'Shirt', quantity: 1, choices: [choice('31', 'Red'), choice('32', 'Blue', true)] },
    { position: 1, productName: 'Cap', quantity: 2, choices: [choice('41', '')] },
  ],
};
const of = (shirt: string): PackChoice => ({
  contents: [
    { variantId: shirt, quantity: 1 },
    { variantId: '41', quantity: 2 },
  ],
  packedNames: { '31': 'Shirt · Red', '32': 'Shirt · Blue', '41': 'Cap' },
});
const PACK: LineDraft = {
  ...{ variantId: '90', productId: '9', name: 'Summer pack', sku: null, listPrice: 2400, quantity: 1 },
  contents: null,
  packedNames: {},
  isPack: true,
};
const packOf = (shirt: string, quantity = 1): LineDraft => ({ ...PACK, ...of(shirt), quantity });

describe('the products of a pack in the order form', () => {
  it('has no contents while a choice is open, then the units of one pack with their names', () => {
    const open = staffStatesOf(OPTIONS, null, null);
    const chosen = staffStatesOf(OPTIONS, { 0: [{ variantId: '31', quantity: 1 }] }, null);

    expect(packChoiceOf(open)).toBeNull();
    expect(packChoiceOf(chosen)).toEqual(of('31'));
  });

  it('lets staff pick what is sold out: the server decides', () => {
    const states = staffStatesOf(OPTIONS, { 0: [{ variantId: '32', quantity: 1 }] }, null);

    expect(packChoiceOf(states)?.contents).toEqual(of('32').contents);
  });

  it('starts from what the line holds, and asks again for what the pack no longer offers', () => {
    const gone = [{ variantId: '39', quantity: 1 }, ...of('31').contents.slice(1)];

    expect(packChoiceOf(staffStatesOf(OPTIONS, null, of('31').contents))).toEqual(of('31'));
    expect(packChoiceOf(staffStatesOf(OPTIONS, null, gone))).toBeNull();
  });

  it('counts a pack added again with the same choice up, and keeps another choice a second line', () => {
    const lines = mergedLines([packOf('31'), packOf('31'), packOf('32')]);

    expect(lines.map(({ contents, quantity }) => [contents?.[0]?.variantId, quantity])).toEqual([
      ['31', 2],
      ['32', 1],
    ]);
  });

  it('changes the choice of one line only, and joins it with a line that already has that choice', () => {
    const [red, blue] = [packOf('31', 2), packOf('32')];

    const changed = withPackChoice([red, blue], blue, of('31'));

    expect(changed).toEqual([packOf('31', 3)]);
  });

  it('knows a pack sold before its contents were kept, so its products can be chosen at once', () => {
    const items = ORDER.items.slice(0, 1).map((item) => ({ ...item, contents: null, components: [], isPack: true }));

    expect(formOfOrder({ ...ORDER, items }).lines).toMatchObject([{ contents: null, isPack: true }]);
  });

  it('names what an order holds, and sees no change in the same choice made again under other names', () => {
    const components = [
      { variantId: '31', name: 'Shirt Red', sku: null, quantity: 1, shareTotal: 1600 },
      { variantId: '41', name: null, sku: null, quantity: 2, shareTotal: 800 },
    ];
    const items = ORDER.items.slice(0, 1).map((item) => ({ ...item, contents: of('31').contents, components }));

    const form = formOfOrder({ ...ORDER, items });
    const [line] = form.lines;
    if (line === undefined) throw new Error('no line');

    expect(packedGoodsOf(line)).toEqual([
      { variantId: '31', quantity: 1, label: 'Shirt Red' },
      { variantId: '41', quantity: 2, label: null },
    ]);
    expect(differs(form, { ...form, lines: withPackChoice(form.lines, line, of('31')) })).toBe(false);
    expect(differs(form, { ...form, lines: withPackChoice(form.lines, line, of('32')) })).toBe(true);
  });
});

import type { PackagingView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_PACKAGING_FORM,
  inUseFirst,
  newPackagingOf,
  packagingActionsOf,
  packagingChangeOf,
  packagingFormOf,
  packagingProblemsOf,
  packagingRightsOf,
} from '../../../dashboard/model/packaging';

const BOX: PackagingView = {
  ...{ id: '11', name: 'Small box', isArchived: false, products: [{ id: '7', name: 'Kaftan' }] },
  ...{ available: 10, transit: 0, delivered: 0, damaged: 0, lowQuantity: 3, isLow: false, price: 50 },
};
const SHIRT = { id: '8', name: 'Shirt' };
const form = packagingFormOf(BOX);

describe('a new packaging', () => {
  it('is sent with what was typed, Arabic digits included', () => {
    const typed = { ...EMPTY_PACKAGING_FORM, name: ' Bag ', price: '٤٠', quantity: '5', products: [SHIRT] };

    expect(newPackagingOf(typed)).toEqual({
      ...{ name: 'Bag', price: 40, lowQuantity: null, quantity: 5, productIds: ['8'], isAlreadyPaid: false },
    });
  });

  it('is paid already only when it was counted at a price and no wallet pays', () => {
    const bag = { ...EMPTY_PACKAGING_FORM, name: 'Bag', isFromWallet: false };

    expect(newPackagingOf({ ...bag, quantity: '5', price: '40' })?.isAlreadyPaid).toBe(true);
    expect(newPackagingOf({ ...bag, quantity: '5' })?.isAlreadyPaid).toBe(false);
  });

  it('names each field that is wrong', () => {
    const wrong = { ...EMPTY_PACKAGING_FORM, price: '1.5', lowQuantity: 'x', quantity: '-1' };

    expect(Object.keys(packagingProblemsOf(wrong)).sort()).toEqual(['lowQuantity', 'name', 'price', 'quantity']);
    expect(packagingProblemsOf(form)).toEqual({});
  });
});

describe('a changed packaging', () => {
  it('sends only what changed, an erased price and low level as none', () => {
    expect(packagingChangeOf(BOX, form)).toBeNull();
    expect(packagingChangeOf(BOX, { ...form, price: '', lowQuantity: '' })).toEqual({ price: null, lowQuantity: null });
    expect(packagingChangeOf(BOX, { ...form, products: [...form.products, SHIRT] })).toEqual({
      productIds: ['7', '8'],
    });
  });

  it('never sends a price the member cannot see', () => {
    const unpriced: PackagingView = { ...BOX, price: undefined };

    expect(packagingChangeOf(unpriced, { ...packagingFormOf(unpriced), name: 'Box' })).toEqual({ name: 'Box' });
  });
});

describe('what a member may do with a packaging', () => {
  it.each([
    [['inventory.packaging.view'], []],
    [['inventory.packaging.adjust'], ['adjust']],
    [['inventory.packaging.edit'], ['edit', 'archive']],
  ])('holding %j is %j', (held, actions) => {
    expect(packagingActionsOf(BOX, packagingRightsOf(new Set(held)))).toEqual(actions);
  });

  it('is to restore an archived one, listed last', () => {
    const archived = { ...BOX, id: '10', isArchived: true };

    expect(packagingActionsOf(archived, packagingRightsOf(new Set(['inventory.packaging.edit'])))).toContain('restore');
    expect(inUseFirst([archived, BOX]).map(({ id }) => id)).toEqual(['11', '10']);
  });

  it('is to set a price only when they see prices too', () => {
    expect(packagingRightsOf(new Set(['inventory.buy-prices.edit'])).canPrice).toBe(false);
  });
});

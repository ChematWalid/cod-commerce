import { INVENTORY_ERROR_CODES as C, type LocationView, type StockVariantView } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { otherOptionIdOf } from '../../dashboard/model/entry-view';
import { detailsOf, errorWordsOf, InventoryApiError } from '../../dashboard/model/errors';
import { FIRST_MOVE_FORM, moveBodyOf, optionsToFill } from '../../dashboard/model/move-form';

const option = (variantId: string, isRemoved = false) => ({ variantId, isRemoved }) as StockVariantView;

describe('the form that moves units to another option', () => {
  it('offers every other option that is still sold', () => {
    const options = [option('1'), option('2'), option('3', true)];

    expect(optionsToFill(options, option('1')).map(({ variantId }) => variantId)).toEqual(['2']);
  });

  it('sends the units typed, damaged ones apart, from the location picked', () => {
    const form = { toVariantId: '2', units: '٣٨', damaged: '2' };

    expect(moveBodyOf(form, { id: '9' } as LocationView)).toEqual({
      ...{ toVariantId: '2', quantity: 38, damaged: 2, locationId: '9' },
    });
    expect(moveBodyOf({ ...form, units: '' }, undefined)).toEqual({ toVariantId: '2', quantity: 0, damaged: 2 });
  });

  it.each([
    ['without an option', { units: '1' }],
    ['without units', { toVariantId: '2' }],
    ['with half a unit', { toVariantId: '2', units: '1.5' }],
  ])('sends nothing %s', (_case, typed) => {
    expect(moveBodyOf({ ...FIRST_MOVE_FORM, ...typed }, undefined)).toBeNull();
  });
});

describe('what a refused move says', () => {
  const wordsOf = (body: object) =>
    errorWordsOf(new InventoryApiError(409, C.OPTION_PRICES_DIFFER, detailsOf(body)), 'en');

  it('names both prices to who may see them, and only that they differ to anybody else', () => {
    const named = wordsOf({ prices: { from: 900, to: 1_000 } });

    expect(named.id).toBe('inventory.code-option-prices-differ-named');
    expect([String(named.values?.['from']), String(named.values?.['to'])]).toEqual([
      expect.stringContaining('900'),
      expect.stringContaining('1,000'),
    ]);
    expect(wordsOf({})).toEqual({ id: 'inventory.code-option-prices-differ' });
  });

  it('and the history says where units went and came from', () => {
    expect([otherOptionIdOf({ direction: 'out' }), otherOptionIdOf({ direction: 'in' })]).toEqual([
      'inventory.entry-to-option',
      'inventory.entry-from-option',
    ]);
  });
});

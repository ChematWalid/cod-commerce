import { describe, expect, it } from 'vitest';
import type { CatalogProductDto } from '../../dashboard/dto';
import { editorFormOf, emptyEditorForm } from '../../dashboard/model/editor-form';
import { settingsSwitchesOf } from '../../dashboard/model/settings-switches';
import { savedRunner } from './editor-fixtures';

const packThat = (state: { readonly soldOut: boolean; readonly isSwitchedOff: boolean }): CatalogProductDto => ({
  ...savedRunner,
  type: 'pack',
  soldOut: state.soldOut,
  settings: { ...savedRunner.settings, soldOut: state.isSwitchedOff, allowOutOfStockOrders: null },
});
const soldOutRowOf = (product: CatalogProductDto) =>
  settingsSwitchesOf(editorFormOf(product)).find(({ key }) => key === 'soldOut');

describe('the switches of the settings section', () => {
  it('offers a product orders without stock, and a pack, saved or new, every other switch', () => {
    const offeredTo = (form: Parameters<typeof settingsSwitchesOf>[0]) =>
      settingsSwitchesOf(form).map(({ key }) => key);
    const others = ['isFragile', 'allowParcelOpening', 'soldOut', 'quantityEnabled'];

    expect(offeredTo(editorFormOf(savedRunner))).toEqual([
      'isFragile',
      'allowParcelOpening',
      'soldOut',
      'allowOutOfStockOrders',
      'quantityEnabled',
    ]);
    expect(offeredTo(editorFormOf(packThat({ soldOut: false, isSwitchedOff: false })))).toEqual(others);
    expect(offeredTo({ ...emptyEditorForm(), type: 'pack' })).toEqual(others);
  });

  it("says why a short pack is sold out and leaves the switch the merchant's", () => {
    expect(soldOutRowOf(packThat({ soldOut: true, isSwitchedOff: false }))).toMatchObject({
      checked: false,
      locked: false,
      hintId: 'catalog.editor-pack-short',
    });
  });

  it.each([
    ['on sale', { soldOut: false, isSwitchedOff: false }],
    ['switched off by hand', { soldOut: true, isSwitchedOff: true }],
  ])('names no product for a pack %s', (_case, state) => {
    expect(soldOutRowOf(packThat(state))).toMatchObject({ checked: state.isSwitchedOff, locked: false, hintId: null });
  });
});

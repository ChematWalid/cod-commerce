import { describe, expect, it } from 'vitest';
import { EDIT_PRODUCTS_KEY, VIEW_PRODUCTS_KEY } from '../../dashboard/constants';
import { editorFormOf } from '../../dashboard/model/editor-form';
import { patchOf } from '../../dashboard/model/editor-patch';
import {
  ORDERS_STOPPED_LABEL_ID,
  SOLD_OUT_LABEL_ID,
  soldOutBadgesOf,
  soldOutOrdersOffered,
  soldOutSwitchOf,
} from '../../dashboard/model/sold-out-view';
import { savedRunner } from './editor-fixtures';

const RUNNER_FORM = editorFormOf(savedRunner);

describe('the sold-out switch of the editor', () => {
  it("is the merchant's own while the product is not fully counted", () => {
    const switched = { ...RUNNER_FORM, settings: { ...RUNNER_FORM.settings, soldOut: true } };

    expect(soldOutSwitchOf(switched)).toEqual({ checked: true, locked: false });
  });

  it.each([true, false])('shows what stock says, locked, once it is: sold out %s', (soldOut) => {
    const switched = { ...RUNNER_FORM.settings, soldOut: !soldOut };
    const counted = { ...editorFormOf({ ...savedRunner, countedFromStock: true, soldOut }), settings: switched };

    expect(soldOutSwitchOf(counted)).toEqual({ checked: soldOut, locked: true });
  });

  it('sends nothing of what stock says', () => {
    const counted = editorFormOf({
      ...savedRunner,
      countedFromStock: true,
      soldOut: true,
      variants: savedRunner.variants.map((variant) => ({ ...variant, soldOut: true })),
    });

    expect(patchOf(RUNNER_FORM, counted)).toEqual({});
  });
});

describe('sold-out marks in the product list (AC6)', () => {
  it.each([
    ['in stock', { soldOut: false, allowOutOfStockOrders: true }, []],
    ['sold out, still taking orders', { soldOut: true, allowOutOfStockOrders: true }, [SOLD_OUT_LABEL_ID]],
    [
      'sold out with orders stopped',
      { soldOut: true, allowOutOfStockOrders: false },
      [SOLD_OUT_LABEL_ID, ORDERS_STOPPED_LABEL_ID],
    ],
    ['in stock with orders stopped earlier', { soldOut: false, allowOutOfStockOrders: false }, []],
  ])('marks a product %s', (_case, settings, labels) => {
    // Act / Assert
    expect(soldOutBadgesOf(settings)).toEqual(labels);
  });

  it('offers Stop orders and Resume orders only on the sold-out tab, to an editor (D2108)', () => {
    // Arrange
    const editor = new Set([VIEW_PRODUCTS_KEY, EDIT_PRODUCTS_KEY]);
    const viewer = new Set([VIEW_PRODUCTS_KEY]);

    // Act / Assert
    expect(soldOutOrdersOffered('sold-out', editor)).toBe(true);
    expect(soldOutOrdersOffered('sold-out', viewer)).toBe(false);
    expect(soldOutOrdersOffered('all', editor)).toBe(false);
  });
});

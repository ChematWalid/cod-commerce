import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EDIT_PRODUCTS_KEY, VIEW_PRODUCTS_KEY } from '../../dashboard/constants';
import { editorFormOf } from '../../dashboard/model/editor-form';
import { patchOf } from '../../dashboard/model/editor-patch';
import {
  FOLLOWS_PRODUCTS_LABEL_ID,
  ORDERS_STOPPED_LABEL_ID,
  SOLD_OUT_LABEL_ID,
  soldOutBadgesOf,
  soldOutOrdersMessageOf,
  soldOutOrdersOffered,
  soldOutSwitchOf,
} from '../../dashboard/model/sold-out-view';
import { savedRunner } from './editor-fixtures';

const RUNNER_FORM = editorFormOf(savedRunner);

describe('the sold-out switch of the editor', () => {
  it("is the merchant's own while the product is not fully counted", () => {
    const switched = { ...RUNNER_FORM, settings: { ...RUNNER_FORM.settings, soldOut: true } };

    expect(soldOutSwitchOf(switched)).toEqual({ checked: true, locked: false, hintId: null });
  });

  it.each([true, false])('shows what stock says, locked, once it is: sold out %s', (soldOut) => {
    const switched = { ...RUNNER_FORM.settings, soldOut: !soldOut };
    const counted = { ...editorFormOf({ ...savedRunner, countedFromStock: true, soldOut }), settings: switched };

    expect(soldOutSwitchOf(counted)).toEqual({
      checked: soldOut,
      locked: true,
      hintId: 'catalog.editor-counted-from-stock',
    });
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
    ['in stock', false, true, []],
    ['sold out, still taking orders', true, true, [SOLD_OUT_LABEL_ID]],
    ['sold out with orders stopped', true, false, [SOLD_OUT_LABEL_ID, ORDERS_STOPPED_LABEL_ID]],
    ['in stock with orders stopped earlier', false, false, []],
  ])('marks a product %s', (_case, soldOut, allowOutOfStockOrders, labels) => {
    const settings = { soldOut, allowOutOfStockOrders };

    expect(soldOutBadgesOf({ type: 'physical', soldOut, settings })).toEqual(labels);
  });

  it.each([
    ['on sale', false, false, []],
    ['short of a product', true, false, [SOLD_OUT_LABEL_ID, FOLLOWS_PRODUCTS_LABEL_ID]],
    ['switched off by hand', true, true, [SOLD_OUT_LABEL_ID, ORDERS_STOPPED_LABEL_ID]],
  ])('marks a pack %s', (_case, soldOut, isSwitchedOff, labels) => {
    const settings = { soldOut: isSwitchedOff, allowOutOfStockOrders: null };

    expect(soldOutBadgesOf({ type: 'pack', soldOut, settings })).toEqual(labels);
  });

  it('knows a pack by its type, whatever its setting holds', () => {
    const settings = { soldOut: false, allowOutOfStockOrders: true };

    expect(soldOutBadgesOf({ type: 'pack', soldOut: true, settings })).toEqual([
      SOLD_OUT_LABEL_ID,
      FOLLOWS_PRODUCTS_LABEL_ID,
    ]);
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

const messageIn = (language: string, id: string): string => {
  const catalogue = readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');
  return catalogue.split(`msgid "${id}"\nmsgstr "`)[1]?.split('"\n')[0] ?? '';
};

describe('the message after Stop orders or Resume orders', () => {
  const told = (command: 'stop' | 'resume', changed: number, skipped: number) =>
    soldOutOrdersMessageOf(command, {
      changed: Array.from({ length: changed }, (_, index) => ({ productId: String(index) })),
      notSoldOut: Array.from({ length: skipped }, (_, index) => String(changed + index)),
    });

  it.each([
    ['stop', 'catalog.orders-stopped-done'],
    ['resume', 'catalog.orders-resumed-done'],
  ] as const)('says how many products %s reached, and how many were left out', (command, id) => {
    expect(told(command, 3, 0)).toEqual({ tone: 'success', id, values: { count: 3, skipped: 0 } });
    expect(told(command, 3, 2)).toEqual({ tone: 'success', id, values: { count: 3, skipped: 2 } });
  });

  it.each(['stop', 'resume'] as const)('says plainly, not as a success, that %s changed nothing', (command) => {
    const id = 'catalog.orders-nothing-changed';

    expect(told(command, 0, 0)).toEqual({ tone: 'info', id, values: { count: 0, skipped: 0 } });
    expect(told(command, 0, 2)).toEqual({ tone: 'info', id, values: { count: 0, skipped: 2 } });
  });

  it.each([
    ['en', '=0 {no sold-out product to change. Packs follow their products.}'],
    ['ar', 'zero {لا يوجد منتج نفدت كميته لتغييره. الحزم تتبع منتجاتها.}'],
  ])('stays true in %s when only packs are sold out: they follow their products', (language, said) => {
    expect(messageIn(language, 'catalog.orders-nothing-changed')).toContain(said);
  });

  it.each(
    (['en', 'ar'] as const).flatMap((language) =>
      [
        ['catalog.orders-stopped-done', 'count'],
        ['catalog.orders-stopped-done', 'skipped'],
        ['catalog.orders-resumed-done', 'count'],
        ['catalog.orders-resumed-done', 'skipped'],
        ['catalog.orders-nothing-changed', 'skipped'],
      ].map(([id = '', value = '']) => ({ language, id, value })),
    ),
  )('has every $language plural of $value in $id', ({ language, id, value }) => {
    const forms = messageIn(language, id).split(`{${value}, plural, `)[1]?.split(', plural, ')[0] ?? '';

    for (const form of new Intl.PluralRules(language).resolvedOptions().pluralCategories) {
      expect(forms).toContain(`${form} {`);
    }
  });
});

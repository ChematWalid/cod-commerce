import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARRIER_LIMITS, INVENTORY_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  canGoOnAfter,
  detailsOf,
  errorWordsOf,
  InventoryApiError,
  isCountRefused,
  isForbidden,
  sheetErrorWordsOf,
  shelfChangedWords,
  SHOWN_CODES,
} from '../../dashboard/model/errors';

const idsIn = (language: string): Set<string> => {
  const po = readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');
  return new Set([...po.matchAll(/msgid "(.+)"\nmsgstr ".+"/g)].map((found) => found[1] ?? ''));
};
const named = (name: string): Error => Object.assign(new Error(name), { name });
const wordsOf = (error: unknown): string => errorWordsOf(error, 'en').id;

describe('the words for a refusal of the inventory API', () => {
  it.each(['ar', 'en'])('has a sentence of its own for every code in %s', (language) => {
    const written = idsIn(language);
    const ids = Object.values(INVENTORY_ERROR_CODES).map((code) => wordsOf(new InventoryApiError(409, code)));

    expect([...SHOWN_CODES].sort()).toEqual(Object.values(INVENTORY_ERROR_CODES).sort());
    expect(ids.filter((id) => !written.has(id))).toEqual([]);
    expect(ids).not.toContain('inventory.error-generic');
  });

  it('names the order that holds a count up only when the server does', () => {
    const code = INVENTORY_ERROR_CODES.ORDER_BEING_SENT;
    const minutes = CARRIER_LIMITS.dispatchGiveUpMinutes;

    const told = errorWordsOf(new InventoryApiError(409, code, detailsOf({ orderNumber: '1001' })), 'en');
    const hidden = errorWordsOf(new InventoryApiError(409, code, detailsOf({ orderNumber: null })), 'en');

    expect(told.values).toEqual({ minutes, number: expect.stringContaining('1001') as string });
    expect(hidden).toEqual({ id: 'inventory.code-order-being-sent', values: { minutes } });
  });

  it('says how many hours an order may wait for its turn', () => {
    const error = new InventoryApiError(409, INVENTORY_ERROR_CODES.ORDER_WAITING, detailsOf({ orderNumber: '1001' }));

    expect(errorWordsOf(error, 'en')).toMatchObject({
      id: 'inventory.code-order-waiting-named',
      values: { hours: CARRIER_LIMITS.dispatchWaitMinutes / 60 },
    });
  });

  it('reads nothing from an answer that is no refusal of ours', () => {
    const nothing = { orderNumber: null, productNames: [] };

    expect([detailsOf(null), detailsOf('<html>'), detailsOf({ products: [{ id: 1 }] })]).toEqual([
      nothing,
      nothing,
      nothing,
    ]);
  });

  it('tells a lost connection, no answer, another store and a missing permission apart', () => {
    const ids = [
      new TypeError('Failed to fetch'),
      named('TimeoutError'),
      named('StoreSwitchedError'),
      new InventoryApiError(403, undefined),
      new InventoryApiError(429, undefined),
      new InventoryApiError(500, undefined),
    ].map(wordsOf);

    expect(new Set(ids).size).toBe(ids.length);
    expect(isForbidden(new InventoryApiError(403, 'inventory.store-stock-forbidden'))).toBe(true);
  });
});

describe('a count that is refused', () => {
  const { COUNT_CHANGED, COUNT_UNANSWERED, NOT_ENOUGH_ON_SHELF } = INVENTORY_ERROR_CODES;
  const refusedFor = (code: string) => new InventoryApiError(409, code);

  it('is made again only when its questions or its number are out of date', () => {
    const errors = [
      ...[COUNT_CHANGED, COUNT_UNANSWERED, NOT_ENOUGH_ON_SHELF].map(refusedFor),
      new TypeError('x'),
      null,
    ];

    expect(errors.map(isCountRefused)).toEqual([true, true, false, false, false]);
  });

  it('says from which number to which the shelf changed, when both are seen and differ', () => {
    const changed = refusedFor(COUNT_CHANGED);

    expect(shelfChangedWords(changed, 8, 10)).toEqual({
      id: 'inventory.count-changed-from',
      values: { before: 8, now: 10 },
    });
    expect([shelfChangedWords(changed, 8, 8), shelfChangedWords(changed, undefined, 10)]).toEqual([null, null]);
    expect([shelfChangedWords(changed, 8, undefined), shelfChangedWords(refusedFor(COUNT_UNANSWERED), 8, 10)]).toEqual([
      null,
      null,
    ]);
  });
});

describe('a stock sheet that stopped half way', () => {
  it('can go on after a lost connection, a busy stock or too many requests', () => {
    const passing = [
      new TypeError('Failed to fetch'),
      named('TimeoutError'),
      new InventoryApiError(409, INVENTORY_ERROR_CODES.CONFLICT),
      new InventoryApiError(429, undefined),
      new InventoryApiError(502, undefined),
    ];

    expect(passing.map(canGoOnAfter)).toEqual(passing.map(() => true));
  });

  it('needs a new upload when the file is gone or changed, or the member lost the key', () => {
    const { SHEET_NOT_FOUND, SHEET_CHANGED, SHEET_PRICE_FORBIDDEN } = INVENTORY_ERROR_CODES;
    const gone = new InventoryApiError(404, SHEET_NOT_FOUND);

    expect(canGoOnAfter(gone)).toBe(false);
    expect(canGoOnAfter(new InventoryApiError(409, SHEET_CHANGED))).toBe(false);
    expect(canGoOnAfter(new InventoryApiError(403, SHEET_PRICE_FORBIDDEN))).toBe(false);
    expect([gone, new TypeError('x')].map((error) => sheetErrorWordsOf(error, 'en').id)).toEqual([
      'inventory.sheet-gone',
      'inventory.error-offline',
    ]);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MOVE_CONFLICT_CODE, ORDER_COMMENT_LIMIT_CODE, ORDER_NOT_FOUND_CODE, RETURN_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  codeMessageIdOf,
  errorMessageIdOf,
  GENERIC_ERROR_ID,
  isStale,
  ReturnsApiError,
  SHOWN_CODES,
} from '../../dashboard/model/errors';

const catalogue = (language: string): Map<string, string> => {
  const po = readFileSync(join(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');
  return new Map([...po.matchAll(/msgid "(.+)"\nmsgstr "(.*)"/g)].map((found) => [found[1] ?? '', found[2] ?? '']));
};

describe('the words for a refusal', () => {
  it('has a sentence for every code the returns page can meet', () => {
    const codes = [
      ...Object.values(RETURN_ERROR_CODES),
      MOVE_CONFLICT_CODE,
      ORDER_COMMENT_LIMIT_CODE,
      ORDER_NOT_FOUND_CODE,
    ];

    expect([...SHOWN_CODES].sort()).toEqual([...codes].sort());
    expect(codeMessageIdOf('something.else')).toBe(GENERIC_ERROR_ID);
  });

  it.each(['ar', 'en'])('writes each of them in %s', (language) => {
    const words = catalogue(language);

    for (const code of SHOWN_CODES) expect(words.get(codeMessageIdOf(code)), code).toBeTruthy();
  });

  it('tells a refusal, a lost connection and a forbidden request apart', () => {
    expect(errorMessageIdOf(new ReturnsApiError(409, 'returns.not-returned'))).toBe(
      codeMessageIdOf('returns.not-returned'),
    );
    expect(errorMessageIdOf(new TypeError('Failed to fetch'))).toBe('returns.error-offline');
    expect(errorMessageIdOf(new ReturnsApiError(403, undefined))).toBe('returns.error-forbidden');
  });

  it('closes a dialog only when the return it shows is out of date', () => {
    expect(isStale(new ReturnsApiError(409, 'returns.already-processed'))).toBe(true);
    expect(isStale(new ReturnsApiError(404, 'returns.not-found'))).toBe(true);
    expect(isStale(new ReturnsApiError(422, 'returns.quantity-invalid'))).toBe(false);
    expect(isStale(new TypeError('Failed to fetch'))).toBe(false);
  });
});

describe('a write that got no answer', () => {
  it('says the outcome is unknown, not that it failed', () => {
    const expired = Object.assign(new Error('signal timed out'), { name: 'TimeoutError' });

    expect([errorMessageIdOf(expired), isStale(expired)]).toEqual(['returns.error-unknown-outcome', false]);
  });
});

describe('a move that lost a race', () => {
  it('keeps the dialog and what was typed, since nothing was saved', () => {
    expect(isStale(new ReturnsApiError(409, 'order-ops.move-conflict'))).toBe(false);
  });
});

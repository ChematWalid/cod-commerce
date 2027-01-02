import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FINANCE_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  archivedWalletWordsOf,
  errorWordsOf,
  failureOf,
  FinanceApiError,
  heldNowOf,
  SHOWN_CODES,
  unknownEndsOf,
} from '../../dashboard/model/errors';
import { categoryLabelOf } from '../../dashboard/model/expense-category';

const DASHBOARD = join(__dirname, '../../dashboard');
const wordsIn = (language: string): ReadonlyMap<string, string> => {
  const po = readFileSync(join(DASHBOARD, `i18n/${language}.po`), 'utf8');
  return new Map([...po.matchAll(/msgid "(.+)"\nmsgstr "(.+)"/g)].map(([, id = '', text = '']) => [id, text]));
};
const sources = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', '*.ts', '*.tsx'], {
  cwd: DASHBOARD,
  encoding: 'utf8',
}).split('\n');
const PAGE_IDS = ['finance.wallets', 'finance.costs'];
const used = new Set(
  sources
    .filter((file) => file !== '')
    .flatMap((file) => readFileSync(join(DASHBOARD, file), 'utf8').match(/(?<=['"])finance\.[\w.-]+(?=['"])/g) ?? [])
    .filter((id) => !PAGE_IDS.includes(id)),
);

describe('the words of the wallets and costs pages', () => {
  it.each(['ar', 'en'])('are written for every id the page uses, and no other, in %s', (language) => {
    expect([...wordsIn(language).keys()].sort()).toEqual([...used].sort());
  });

  it.each(['ar', 'en'])('carry the mark that keeps their id, in %s', (language) => {
    const po = readFileSync(join(DASHBOARD, `i18n/${language}.po`), 'utf8');

    expect(po.match(/(?<!#\. js-lingui-explicit-id\n)msgid ".+"/g)).toBeNull();
  });

  it('take the same values in both languages', () => {
    const valuesOf = (text = ''): string => [...new Set(text.match(/\{\w+/g))].sort().join();
    const [ar, en] = [wordsIn('ar'), wordsIn('en')];

    expect([...en.keys()].filter((id) => valuesOf(en.get(id)) !== valuesOf(ar.get(id)))).toEqual([]);
  });

  it('have a sentence of their own for every refusal of the server', () => {
    const ids = Object.values(FINANCE_ERROR_CODES).map((code) => errorWordsOf(new FinanceApiError(409, code)).id);

    expect([...SHOWN_CODES].sort()).toEqual(Object.values(FINANCE_ERROR_CODES).sort());
    expect(ids).not.toContain('finance.error-generic');
  });

  it('tell why a write-off is refused, not only that it is', () => {
    const refused = new FinanceApiError(403, FINANCE_ERROR_CODES.WRITE_OFF_NOT_ALLOWED);

    expect(errorWordsOf(refused).id).toBe('finance.code-write-off-not-allowed');
  });

  it('name the archived wallet when the server does, for the member who has to bring it back', () => {
    const refused = (wallet: object) =>
      archivedWalletWordsOf(new FinanceApiError(409, FINANCE_ERROR_CODES.WALLET_ARCHIVED, { wallet }));

    expect(refused({ id: '7', name: 'Drawer' })).toMatchObject({
      ...{ id: 'finance.code-archived-wallet-named', values: { name: expect.stringContaining('Drawer') as string } },
    });
    expect(refused({ id: '7' })).toBeUndefined();
    expect(archivedWalletWordsOf(new TypeError('offline'))).toBeUndefined();
  });

  it('name a cost without a name by its category', () => {
    expect([categoryLabelOf('salaries', 'ar'), categoryLabelOf('salaries', 'en')]).toEqual(['الرواتب', 'Salaries']);
  });

  it('tell a lost connection, no answer and a missing permission apart', () => {
    const slow = Object.assign(new Error('slow'), { name: 'TimeoutError' });
    const errors = [new TypeError('Failed to fetch'), slow, new FinanceApiError(403, 'FORBIDDEN'), null];

    expect(errors.map((error) => errorWordsOf(error).id)).toEqual([
      'finance.error-offline',
      'finance.error-no-answer',
      'finance.error-forbidden',
      'finance.error-generic',
    ]);
  });
});

describe('what a refusal carries', () => {
  it('gives the new figures of a carrier only from the refusal that sends them', () => {
    const held = { held: '700', orderCount: 1, heldKey: 'k', openCharges: '0' };

    expect(heldNowOf(new FinanceApiError(409, FINANCE_ERROR_CODES.HELD_CHANGED, { held }))).toEqual(held);
    expect(heldNowOf(new FinanceApiError(409, FINANCE_ERROR_CODES.CONFLICT, { held }))).toBeUndefined();
  });

  it('names the orders whose end nobody knows', () => {
    const orders = [{ id: '7', orderNumber: '1007' }];

    expect(unknownEndsOf(new FinanceApiError(409, FINANCE_ERROR_CODES.PARCEL_END_UNKNOWN, { orders }))).toEqual(orders);
    expect(unknownEndsOf(new TypeError('offline'))).toEqual([]);
  });
});

describe('the failure a dialog tells', () => {
  const told = new FinanceApiError(409, FINANCE_ERROR_CODES.HELD_CHANGED, { held: { held: '700' } });
  const refused = new FinanceApiError(422, FINANCE_ERROR_CODES.CHARGES_OUT_OF_RANGE);

  it('is the one of the figures once the new figures of a refused save are shown', () => {
    expect(failureOf(told, refused)).toEqual({ of: 'figures', error: refused });
    expect(failureOf(null, told)).toBeNull();
  });

  it('is the one of the save while it stands', () => {
    expect(failureOf(refused, null)).toEqual({ of: 'save', error: refused });
    expect(failureOf(refused, refused)).toMatchObject({ of: 'save' });
  });
});

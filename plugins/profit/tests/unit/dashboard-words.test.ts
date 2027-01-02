import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FAILURE_TEXT_IDS, FINANCE_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { errorIdOf, mayRetry, ProfitApiError } from '../../dashboard/model/errors';

const DASHBOARD = join(__dirname, '../../dashboard');
const poOf = (language: string): string => readFileSync(join(DASHBOARD, `i18n/${language}.po`), 'utf8');
const wordsIn = (language: string): ReadonlyMap<string, string> =>
  new Map([...poOf(language).matchAll(/msgid "(.+)"\nmsgstr "(.+)"/g)].map(([, id = '', text = '']) => [id, text]));
const sources = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', '*.ts', '*.tsx'], {
  cwd: DASHBOARD,
  encoding: 'utf8',
}).split('\n');
const used = new Set(
  sources
    .filter((file) => file !== '')
    .flatMap((file) => readFileSync(join(DASHBOARD, file), 'utf8').match(/(?<=['"])profit\.[\w.-]+(?=['"])/g) ?? []),
);

describe('the words of the profit report', () => {
  it.each(['ar', 'en'])('are written for every id the page uses, and no other, in %s', (language) => {
    expect([...wordsIn(language).keys()].sort()).toEqual([...used].sort());
  });

  it.each(['ar', 'en'])('carry the mark that keeps their id, in %s', (language) => {
    expect(poOf(language).match(/(?<!#\. js-lingui-explicit-id\n)msgid ".+"/g)).toBeNull();
  });

  it('take the same values in both languages', () => {
    const valuesOf = (text = ''): string => [...new Set(text.match(/\{\w+/g))].sort().join();
    const [ar, en] = [wordsIn('ar'), wordsIn('en')];

    expect([...en.keys()].filter((id) => valuesOf(en.get(id)) !== valuesOf(ar.get(id)))).toEqual([]);
  });

  it.each([
    ['en', /too many orders.*Choose a shorter one/],
    ['ar', /طلبات أكثر.*اختر مدة أقصر/],
  ])('advise a shorter period when one holds too many orders, in %s', (language, advice) => {
    expect(wordsIn(language).get('profit.range-too-large')).toMatch(advice);
  });

  it('say why a report does not open, and offer to try again only where that can help', () => {
    const errors = [
      new TypeError('Failed to fetch'),
      new ProfitApiError(403, undefined),
      new ProfitApiError(422, FINANCE_ERROR_CODES.INVALID_INPUT),
      new ProfitApiError(404, FINANCE_ERROR_CODES.STORE_NOT_FOUND),
      new ProfitApiError(422, FINANCE_ERROR_CODES.RANGE_TOO_LARGE),
      new ProfitApiError(500, undefined),
    ];

    expect(errors.map((error) => [errorIdOf(error), mayRetry(error)])).toEqual([
      [FAILURE_TEXT_IDS.offline, true],
      [FAILURE_TEXT_IDS.forbidden, false],
      ['profit.days-invalid', false],
      ['profit.store-not-found', false],
      ['profit.range-too-large', false],
      [FAILURE_TEXT_IDS.unknown, true],
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { LINE_PROBLEM_REASONS } from '../../src/pricing/line-problems';
import { publicQuoteSchema } from '../../src/storefront/checkout';
import { formatMessage } from '../../src/storefront/i18n/catalogue';
import { quoteFixture } from '../storefront/quote-fixture';

const read = (lineProblems: unknown) => publicQuoteSchema.parse({ ...quoteFixture(), lineProblems }).lineProblems;

describe('the line problems of a public quote', () => {
  it('reads a quote of a server that sends none as having none', () => {
    expect(read(undefined)).toEqual([]);
  });

  it('reads a reason it does not know as not available, and drops fields it does not know', () => {
    expect(read([{ variantId: '7', reason: 'from-a-newer-server', line: 2 }])).toEqual([
      { variantId: '7', reason: 'not-available' },
    ]);
  });

  it('keeps several problems of one variant', () => {
    const problems = [
      { variantId: '7', reason: 'sold-out' },
      { variantId: '7', reason: 'not-available' },
    ];
    expect(read(problems)).toEqual(problems);
  });

  it.each(['ar', 'fr', 'en'] as const)(
    'has a text for every reason in %s, and never says how many are left',
    (locale) => {
      const texts = LINE_PROBLEM_REASONS.map((reason) => formatMessage(locale, `checkout.lineProblem.${reason}`));
      expect(new Set(texts).size).toBe(LINE_PROBLEM_REASONS.length);
      expect(texts.join(' ')).not.toMatch(/[\d{}٠-٩]/);
    },
  );
});

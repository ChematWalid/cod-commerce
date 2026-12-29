import { describe, expect, it } from 'vitest';
import {
  asksToChooseAgain,
  cartRefusalOf,
  LINE_PROBLEM_REASONS,
  LINE_PROBLEM_LIMITS,
} from '../../src/pricing/line-problems';
import { MAX_ORDER_PACKED_PRODUCTS, MAX_ORDER_UNITS } from '../../src/pricing/pack-contents';
import { publicQuoteSchema } from '../../src/storefront/checkout';
import { formatMessage } from '../../src/storefront/i18n/catalogue';
import { quoteFixture } from '../storefront/quote-fixture';

const read = (lineProblems: unknown) => publicQuoteSchema.parse({ ...quoteFixture(), lineProblems }).lineProblems;

describe('the line problems of a public quote', () => {
  it('reads a quote of a server that sends none as having none', () => {
    expect(read(undefined)).toEqual([]);
  });

  it('reads a reason it does not know as not available, and drops fields it does not know', () => {
    expect(read([{ variantId: '7', reason: 'from-a-newer-server', left: 2 }])).toEqual([
      { variantId: '7', reason: 'not-available' },
    ]);
  });

  it('keeps which line, as sent, a pack was refused on', () => {
    const problems = [
      { variantId: '90', reason: 'choice-needed', line: 0 },
      { variantId: '90', reason: 'pack-changed', line: 2 },
      { variantId: '7', reason: 'not-available', line: null },
    ];
    expect(read(problems)).toEqual(problems);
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
      const withoutLimit = texts.map((text) => text.replace('{max}', ''));
      expect(new Set(texts).size).toBe(LINE_PROBLEM_REASONS.length);
      expect(withoutLimit.join(' ')).not.toMatch(/[\d{}٠-٩]/);
    },
  );
});

describe('what a refused cart is refused for', () => {
  const problem = (reason: (typeof LINE_PROBLEM_REASONS)[number]) => ({ variantId: '7', reason });

  it.each([
    ['not-available', 'unavailable'],
    ['sold-out', 'unavailable'],
    ['too-few-left', 'unavailable'],
    ['choice-needed', 'pack'],
    ['pack-changed', 'pack'],
    ['too-many-units', 'too-many-units'],
    ['too-many-products', 'too-many-products'],
  ] as const)('%s means %s', (reason, refusal) => {
    expect(cartRefusalOf([problem(reason)])).toBe(refusal);
  });

  it.each([
    [['pack-changed', 'not-available'], 'unavailable'],
    [['too-many-units', 'choice-needed'], 'pack'],
  ] as const)('of %j the first to solve is told, wherever it stands in the list: %s', (reasons, refusal) => {
    const problems = reasons.map(problem);

    expect([cartRefusalOf(problems), cartRefusalOf(problems.toReversed())]).toEqual([refusal, refusal]);
  });

  it('is unavailable when no line says why', () => {
    expect(cartRefusalOf([])).toBe('unavailable');
  });

  it('has the limits an order is checked against', () => {
    expect(LINE_PROBLEM_LIMITS).toEqual({
      'too-many-units': MAX_ORDER_UNITS,
      'too-many-products': MAX_ORDER_PACKED_PRODUCTS,
    });
  });
});

describe('a line the buyer mends by choosing again', () => {
  it('is one that needs a choice or whose pack changed, and no other', () => {
    expect(LINE_PROBLEM_REASONS.filter(asksToChooseAgain)).toEqual(['choice-needed', 'pack-changed']);
  });
});

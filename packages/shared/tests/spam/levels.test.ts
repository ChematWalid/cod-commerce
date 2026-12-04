import { describe, expect, it } from 'vitest';
import {
  distinctDigitsOf,
  isTestName,
  SPAM_DUPLICATE_WINDOW_HOURS,
  SPAM_LEVELS,
  spamHoldsAt,
  type SpamSample,
} from '../../src/spam';

/** Fixed submissions, each a fact set the evaluator would see; the level decides which are held. */
const FIXTURES: readonly SpamSample[] = [
  { name: 'Amina Benali', phoneE164: '+213551234567', submissions24h: 1, phones24h: 1, wilayas24h: 1 },
  { name: 'test', phoneE164: '+213551234567', submissions24h: 1, phones24h: 1, wilayas24h: 1 },
  { name: 'Karim', phoneE164: '+213555555555', submissions24h: 1, phones24h: 1, wilayas24h: 1 },
  { name: 'Karim', phoneE164: '+213550505050', submissions24h: 1, phones24h: 1, wilayas24h: 1 },
  { name: 'Karim', phoneE164: '+213550505051', submissions24h: 1, phones24h: 1, wilayas24h: 1 },
  { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 6, phones24h: 1, wilayas24h: 1 },
  { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 12, phones24h: 1, wilayas24h: 1 },
  { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 3, phones24h: 3, wilayas24h: 1 },
  { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 6, phones24h: 5, wilayas24h: 1 },
  { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 3, phones24h: 1, wilayas24h: 3 },
];

const heldAt = (level: 'off' | 'standard' | 'strict'): number[] =>
  FIXTURES.flatMap((sample, index) => (spamHoldsAt(level, sample).length > 0 ? [index] : []));

describe('spam protection levels (D4505)', () => {
  it('holds none of the built-in reasons at Off', () => {
    // Act
    const held = heldAt('off');
    // Assert
    expect(held).toEqual([]);
  });

  it('holds strictly more at Strict than at Standard on the fixed fixtures', () => {
    // Act
    const standard = heldAt('standard');
    const strict = heldAt('strict');
    // Assert
    expect(standard.every((index) => strict.includes(index))).toBe(true);
    expect(strict.length).toBeGreaterThan(standard.length);
  });

  it('never holds a plain order at any level', () => {
    for (const level of ['off', 'standard', 'strict'] as const) {
      expect(spamHoldsAt(level, FIXTURES[0] as SpamSample)).toEqual([]);
    }
  });

  it('holds a test order with a junk phone for TEST_ORDER and JUNK_PHONE with its distinct digits', () => {
    // Arrange
    const sample = { name: 'Test', phoneE164: '+213555555555', submissions24h: 1, phones24h: 1, wilayas24h: 1 };
    // Act
    const reasons = spamHoldsAt('standard', sample);
    // Assert
    expect(reasons).toEqual([{ code: 'TEST_ORDER' }, { code: 'JUNK_PHONE', params: { distinctDigits: 1 } }]);
  });

  it('names the velocity limit it crossed', () => {
    const sample = { name: 'Yacine', phoneE164: '+213661234567', submissions24h: 12, phones24h: 5, wilayas24h: 1 };
    expect(spamHoldsAt('standard', sample)).toEqual([
      { code: 'DEVICE_VELOCITY', params: { submissions24h: 12, wilayas24h: 1 } },
      { code: 'PHONE_VELOCITY', params: { phones24h: 5 } },
    ]);
  });

  it('gives every level a row', () => {
    expect(Object.keys(SPAM_LEVELS).sort()).toEqual(['off', 'standard', 'strict']);
  });
});

describe('junk phone and test name', () => {
  it.each([
    ['+213555555555', 1],
    ['+213550505050', 2],
    ['+213551234567', 7],
  ])('counts the distinct digits of %s after the country code', (phone, digits) => {
    expect(distinctDigitsOf(phone)).toBe(digits);
  });

  it.each(['test', 'TEST', '  Test  order ', 'تجربة', 'essai'])('reads %j as a test name', (name) => {
    expect(isTestName(name)).toBe(true);
  });

  it.each(['Testa Amina', 'Amina Benali', 'contest'])('reads %j as a real name', (name) => {
    expect(isTestName(name)).toBe(false);
  });
});

describe('the duplicate window (D4512)', () => {
  it('is a whole number of hours read from the levels data', () => {
    // Assert
    expect(Number.isInteger(SPAM_DUPLICATE_WINDOW_HOURS)).toBe(true);
    expect(SPAM_DUPLICATE_WINDOW_HOURS).toBeGreaterThanOrEqual(1);
  });
});

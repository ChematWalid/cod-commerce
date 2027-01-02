import { describe, expect, it } from 'vitest';
import { withoutGenerated } from '../src/without-generated';

describe('withoutGenerated', () => {
  it.each([
    ['an id', '{"path":"/expenses/salaries/265098707731337216/correction"}', '31337'],
    ['a UUID', '{"key":"3f0c1f0e-4321-4b7e-9a51-0d6f3c1f7a11"}', '4321'],
    ['the time of an answer', '{"timestamp":"2027-01-02T14:09:31.999Z"}', '999'],
    ['the time of a row', '2027-01-02 14:09:31.999123+00', '999'],
  ])('takes out %s that holds the digits of a value', (_what, text, value) => {
    expect(text).toContain(value);
    expect(withoutGenerated(text)).not.toContain(value);
  });

  it.each([
    ['a number', '{"id":"265098707731337216","amount":31337}'],
    ['a text', '{"message":"31337 was paid"}'],
    ['a part of a longer amount', '{"amountInCentimes":3133700}'],
    ['a fraction', '{"amount":"31337.5"}'],
    ['a path', '{"path":"/salaries/31337"}'],
  ])('keeps a value leaked as %s', (_how, text) => {
    expect(withoutGenerated(text)).toContain('31337');
  });
});

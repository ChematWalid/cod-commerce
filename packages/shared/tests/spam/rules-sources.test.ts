import { describe, expect, it } from 'vitest';
import { SPAM_RULE_SCHEMA, trafficSourceOf } from '../../src/spam';

const SOURCE_OPTIONS = SPAM_RULE_SCHEMA.fields
  .find((field) => field.id === 'source')
  ?.ops.flatMap(({ value }) => (value.type === 'enum_list' ? value.options : []));

describe('trafficSourceOf (D4602)', () => {
  it.each([
    [{ utmSource: 'facebook' }, 'facebook'],
    [{ utmSource: 'FB' }, 'facebook'],
    [{ utmSource: 'ig' }, 'instagram'],
    [{ utmSource: 'Instagram_Stories' }, 'instagram'],
    [{ utmSource: 'tiktok' }, 'tiktok'],
    [{ utmSource: 'snapchat' }, 'snapchat'],
    [{ utmSource: 'google' }, 'google'],
    [{ referrer: 'https://l.facebook.com/' }, 'facebook'],
    [{ referrer: 'https://www.google.com/' }, 'google'],
    [{ utmSource: 'newsletter', referrer: 'https://www.tiktok.com/' }, 'tiktok'],
    [{ utmSource: 'newsletter' }, 'other'],
    [{ adId: 'abc123' }, 'other'],
    [{}, 'direct'],
    [undefined, 'direct'],
  ])('reads %j as %s', (attribution, source) => {
    expect(trafficSourceOf(attribution)).toBe(source);
  });

  it('answers only sources the rule schema offers', () => {
    const answers = [undefined, { utmSource: 'x' }, { utmSource: 'facebook' }, { referrer: 'https://google.com' }];
    expect(answers.map(trafficSourceOf).every((source) => SOURCE_OPTIONS?.includes(source))).toBe(true);
  });
});

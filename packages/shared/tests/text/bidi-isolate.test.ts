import { describe, expect, it } from 'vitest';
import { formatDzdAmount } from '../../src/index';
import { isolateLtr, isolateName } from '../../src/text/bidi-isolate';

describe('isolateLtr', () => {
  it('wraps a phone, an order number and a count in LRI ... PDI', () => {
    expect(isolateLtr('0551 23 45 67')).toBe('⁦0551 23 45 67⁩');
    expect(isolateLtr('#00000042')).toBe('⁦#00000042⁩');
    expect(isolateLtr('0 / 3')).toBe('⁦0 / 3⁩');
  });

  it('wraps an empty string too (an empty run, never a missing mark)', () => {
    expect(isolateLtr('')).toBe('\u2066\u2069');
  });

  it('takes a number as it is', () => {
    expect(isolateLtr(12)).toBe('⁦12⁩');
  });

  it.each(['ar', 'en'])('isolates a money amount formatted for %s', (language) => {
    const text = isolateLtr(formatDzdAmount(9000, language));
    expect(text.startsWith('⁦')).toBe(true);
    expect(text.endsWith('⁩')).toBe(true);
    expect(text).toMatch(/9.?000/);
  });
});

describe('isolateName', () => {
  it('sets a name apart by its own first letter (FSI ... PDI)', () => {
    expect(isolateName('Karim Haddad')).toBe('⁨Karim Haddad⁩');
  });
});

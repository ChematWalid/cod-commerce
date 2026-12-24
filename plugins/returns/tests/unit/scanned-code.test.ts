import { describe, expect, it } from 'vitest';
import { codesOf } from '../../domain/scanned-code';

describe('the spellings a typed code may be stored in', () => {
  it.each(['#12', '12', '#00000012', '# 12', '00000012'])('finds order number #00000012 typed as %s', (typed) => {
    expect(codesOf(typed)).toContain('#00000012');
  });

  it.each(['yal-ab1', 'AB 12', '#AB1'])('reads no order number in %s', (typed) => {
    expect(codesOf(typed)).toEqual([...new Set([typed, typed.toUpperCase(), typed.toLowerCase()])]);
  });
});

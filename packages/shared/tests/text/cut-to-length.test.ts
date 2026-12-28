import { describe, expect, it } from 'vitest';
import { cutToLength } from '../../src/text/cut-to-length';

describe('cutting text to a length', () => {
  it('leaves a text that fits as it is', () => {
    expect(cutToLength('Copy of Standard', 16)).toBe('Copy of Standard');
  });

  it('cuts to the longest text that fits (UTF-16 units), never inside a character', () => {
    expect(cutToLength('Copy 😀😀', 7)).toBe('Copy 😀');
    expect(cutToLength('Copy 😀😀', 8)).toBe('Copy 😀');
  });
});

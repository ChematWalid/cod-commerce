import { describe, expect, it } from 'vitest';
import { cutText, lineOf } from '../../domain/text';

describe('cutText', () => {
  it('cuts at the limit, and before a character that would be halved', () => {
    // Act
    const cuts = [cutText('abcd', 3), cutText('ab😀', 3), cutText('ab😀', 4)];

    // Assert
    expect(cuts).toEqual(['abc', 'ab', 'ab😀']);
  });
});

describe('lineOf', () => {
  it('makes one line without control, bidi or broken characters', () => {
    // Act
    const line = lineOf(' a\u0000b\r\nc\u202Ed\uD800e\u2028f ', 100);

    // Assert
    expect(line).toBe('a b cde f');
  });

  it('keeps Arabic text', () => {
    expect(lineOf('لا يرد على الإتصال', 100)).toBe('لا يرد على الإتصال');
  });
});

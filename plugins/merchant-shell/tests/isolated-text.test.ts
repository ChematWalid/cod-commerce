import { describe, expect, it } from 'vitest';
import { isolatedText } from '../dashboard/model/isolated-text';

describe('isolatedText', () => {
  it('isolates merchant text put inside a translated sentence', () => {
    // Act
    const name = isolatedText('Summer 2026!');

    // Assert
    expect(name).toBe('⁨Summer 2026!⁩');
  });
});

import { describe, expect, it } from 'vitest';
import { widgetLanguageOf } from '../../src/challenge/messages';

describe('the Turnstile widget language of the challenge page', () => {
  it.each(['ar', 'fr', 'en'])('speaks the store page language %s', (language) => {
    // Arrange, Act
    const chosen = widgetLanguageOf(language);

    // Assert
    expect(chosen).toBe(language);
  });

  it.each([undefined, '', 'de', 'ar-eg', ['ar']])('leaves anything else to Turnstile (%s)', (raw) => {
    // Arrange, Act
    const chosen = widgetLanguageOf(raw);

    // Assert
    expect(chosen).toBe('auto');
  });
});

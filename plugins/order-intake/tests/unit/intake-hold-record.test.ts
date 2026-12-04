import { describe, expect, it } from 'vitest';
import { heldDraftOf } from '../../domain/intake-hold-record';
import { aDraft } from '../support/intake-fixtures';

describe('the draft a hold keeps', () => {
  it('drops the Turnstile token (D3429) and the raw user agent (D4516), and keeps the rest', () => {
    // Arrange
    const draft = aDraft({ turnstileToken: 'XXXX.DUMMY.TOKEN', userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1' });

    // Act
    const held = heldDraftOf(draft);

    // Assert
    expect(Object.keys(held).sort()).toEqual(Object.keys(aDraft()).sort());
    expect(held).toEqual(aDraft());
  });
});

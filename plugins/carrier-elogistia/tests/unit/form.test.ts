import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ELOGISTIA_FORM } from '../../domain/form';

describe('the connect form of Elogistia', () => {
  it('stores the key as a credential', () => {
    // Act
    const checked = validateCarrierFields(ELOGISTIA_FORM, { apiKey: 'synthetic' });

    // Assert
    expect(checked).toEqual({ ok: true, credentials: { apiKey: 'synthetic' }, config: {} });
  });

  it('asks for the key', () => {
    // Act
    const checked = validateCarrierFields(ELOGISTIA_FORM, {});

    // Assert
    expect(checked).toEqual({ ok: false, problems: [{ field: 'apiKey', problem: 'required' }] });
  });
});

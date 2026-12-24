import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ECOM_CAPABILITIES } from '../../domain/capabilities';
import { ECOM_FORM } from '../../domain/form';

describe('the connect form of Ecom Delivery', () => {
  it('stores what is secret as a credential', () => {
    // Act
    const checked = validateCarrierFields(ECOM_FORM, { apiKey: 'synthetic', apiToken: 'synthetic' });

    // Assert
    expect(checked).toEqual({ ok: true, credentials: { apiKey: 'synthetic', apiToken: 'synthetic' }, config: {} });
  });

  it('asks for every field', () => {
    // Act
    const checked = validateCarrierFields(ECOM_FORM, {});

    // Assert
    expect(checked).toEqual({
      ok: false,
      problems: [
        { field: 'apiKey', problem: 'required' },
        { field: 'apiToken', problem: 'required' },
      ],
    });
  });

  it('promises nothing that has no adapter behind it', () => {
    // Act
    const { usesNetwork, ...promises } = ECOM_CAPABILITIES;

    // Assert
    expect(usesNetwork).toBe(true);
    expect(Object.values(promises)).not.toContain(true);
  });
});

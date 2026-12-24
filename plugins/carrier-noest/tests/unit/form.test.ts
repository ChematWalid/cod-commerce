import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { NOEST_FORM } from '../../domain/form';

describe('the NOEST connect form', () => {
  it('takes the GUID and the token as credentials, and nothing as plain settings', () => {
    // Act
    const read = validateCarrierFields(NOEST_FORM, { userGuid: 'synthetic-guid', apiToken: 'synthetic-token' });

    // Assert
    expect(read).toEqual({
      ok: true,
      credentials: { userGuid: 'synthetic-guid', apiToken: 'synthetic-token' },
      config: {},
    });
  });

  it('asks for both', () => {
    // Act
    const read = validateCarrierFields(NOEST_FORM, {});

    // Assert
    expect(read).toEqual({
      ok: false,
      problems: [
        { field: 'userGuid', problem: 'required' },
        { field: 'apiToken', problem: 'required' },
      ],
    });
  });

  it('hides the token as it is typed', () => {
    expect(NOEST_FORM.find(({ key }) => key === 'apiToken')?.kind).toBe('secret');
  });
});

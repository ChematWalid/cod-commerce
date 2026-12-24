import { validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ZIMOU_CAPABILITIES } from '../../domain/capabilities';
import { ZIMOU_FORM } from '../../domain/form';

describe('the connect form of Zimou Express', () => {
  it('stores what is secret as a credential', () => {
    // Act
    const checked = validateCarrierFields(ZIMOU_FORM, { apiToken: 'synthetic' });

    // Assert
    expect(checked).toEqual({ ok: true, credentials: { apiToken: 'synthetic' }, config: {} });
  });

  it('asks for every field', () => {
    // Act
    const checked = validateCarrierFields(ZIMOU_FORM, {});

    // Assert
    expect(checked).toEqual({ ok: false, problems: [{ field: 'apiToken', problem: 'required' }] });
  });

  it('promises nothing that has no adapter behind it', () => {
    // Act
    const { usesNetwork, ...promises } = ZIMOU_CAPABILITIES;

    // Assert
    expect(usesNetwork).toBe(true);
    expect(Object.values(promises)).not.toContain(true);
  });
});

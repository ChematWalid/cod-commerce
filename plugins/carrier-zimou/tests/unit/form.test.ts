import { type CarrierAdapter, validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierZimouPlugin } from '../../carrier-zimou.plugin';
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

  it('registers a carrier that connects and sends nothing', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    new CarrierZimouPlugin(registrar).onModuleInit();

    // Assert
    expect(registered).toMatchObject([
      { system: 'zimou', experimental: true, capabilities: { connectOnly: true, supportsExchange: false } },
    ]);
  });
});

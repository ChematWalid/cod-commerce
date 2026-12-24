import { type CarrierAdapter, validateCarrierFields } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierEcomPlugin } from '../../carrier-ecom.plugin';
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

  it('registers a carrier that connects and sends nothing', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    new CarrierEcomPlugin(registrar).onModuleInit();

    // Assert
    expect(registered).toMatchObject([
      { system: 'ecom-delivery', experimental: true, capabilities: { connectOnly: true, supportsExchange: false } },
    ]);
  });
});

import type { CarrierAdapter } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierElogistiaPlugin } from '../../carrier-elogistia.plugin';

describe('CarrierElogistiaPlugin', () => {
  it('registers one experimental adapter', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };
    const kit = { api: () => ({}) } as never;

    // Act
    new CarrierElogistiaPlugin(registrar, kit).onModuleInit();

    // Assert
    expect(registered).toMatchObject([
      {
        system: 'elogistia',
        experimental: true,
        capabilities: { polling: true, webhook: false, supportsExchange: false },
      },
    ]);
  });
});

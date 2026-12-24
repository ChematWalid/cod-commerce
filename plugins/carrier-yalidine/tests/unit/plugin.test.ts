import type { CarrierAdapter } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierYalidinePlugin } from '../../carrier-yalidine.plugin';
import { SYSTEMS } from '../../domain/systems';

describe('CarrierYalidinePlugin', () => {
  it('registers one experimental adapter and its webhook per listed system', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const providers: string[] = [];
    const webhooks = { register: ({ provider }: { provider: string }) => void providers.push(provider) } as never;
    const unused = {} as never;
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    const kit = { api: () => unused } as never;
    const built = [kit, webhooks, unused, unused, unused, unused] as const;
    new CarrierYalidinePlugin(registrar, ...built).onModuleInit();

    // Assert
    expect(registered.map(({ system }) => system)).toEqual(Object.keys(SYSTEMS));
    expect(providers).toEqual(Object.keys(SYSTEMS));
    expect(registered.every(({ experimental }) => experimental)).toBe(true);
  });
});

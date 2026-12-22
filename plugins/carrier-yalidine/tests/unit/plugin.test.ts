import type { CarrierAdapter } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierYalidinePlugin } from '../../carrier-yalidine.plugin';
import { SYSTEMS } from '../../domain/systems';

describe('CarrierYalidinePlugin', () => {
  it('registers one experimental adapter per listed system', () => {
    // Arrange
    const registered: CarrierAdapter[] = [];
    const unused = {} as never;
    const registrar = { register: (adapter: CarrierAdapter) => void registered.push(adapter) };

    // Act
    new CarrierYalidinePlugin(registrar, unused, unused, unused, unused).onModuleInit();

    // Assert
    expect(registered.map(({ system }) => system)).toEqual(Object.keys(SYSTEMS));
    expect(registered.every(({ experimental }) => experimental)).toBe(true);
  });
});

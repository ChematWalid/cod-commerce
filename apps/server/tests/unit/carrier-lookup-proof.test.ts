import { CarrierEcomPlugin } from '@cod/plugin-carrier-ecom';
import { CarrierEcotrackPlugin } from '@cod/plugin-carrier-ecotrack';
import { CarrierElogistiaPlugin } from '@cod/plugin-carrier-elogistia';
import { CarrierMaystroPlugin } from '@cod/plugin-carrier-maystro';
import { CarrierNoestPlugin } from '@cod/plugin-carrier-noest';
import { CarrierOsenPlugin } from '@cod/plugin-carrier-osen';
import { CarrierYalidinePlugin } from '@cod/plugin-carrier-yalidine';
import { CarrierZimouPlugin } from '@cod/plugin-carrier-zimou';
import { CarrierZrPlugin } from '@cod/plugin-carrier-zr';
import type { CarrierAdapter } from '@cod/shared';
import type { Type } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CARRIER_ADAPTER_PLUGINS } from '../../src/config/carrier-plugins';

type Lookup = readonly ['every-parcel' | 'all-but-exchanges' | 'never' | 'no-lookup', 'by-number' | 'by-own-id'];

const DECLARED = new Map<Type, Lookup>([
  [CarrierYalidinePlugin, ['every-parcel', 'by-number']],
  [CarrierZrPlugin, ['all-but-exchanges', 'by-number']],
  [CarrierEcotrackPlugin, ['never', 'by-number']],
  [CarrierElogistiaPlugin, ['no-lookup', 'by-number']],
  [CarrierMaystroPlugin, ['no-lookup', 'by-own-id']],
  [CarrierNoestPlugin, ['no-lookup', 'by-number']],
  [CarrierEcomPlugin, ['no-lookup', 'by-number']],
  [CarrierZimouPlugin, ['no-lookup', 'by-number']],
  [CarrierOsenPlugin, ['no-lookup', 'by-number']],
]);

function adaptersOf(plugin: Type): CarrierAdapter[] {
  const adapters: CarrierAdapter[] = [];
  const registrar = { register: (adapter: CarrierAdapter) => void adapters.push(adapter) };
  const kit = { api: () => ({}) };
  const webhooks = { register: () => undefined };
  const built = Reflect.construct(plugin, [registrar, kit, webhooks]) as { onModuleInit(): void };
  built.onModuleInit();
  return adapters;
}

const lookupOf = (adapter: CarrierAdapter): Lookup => [
  adapter.findParcel === undefined ? 'no-lookup' : (adapter.capabilities.notFoundIsProof ?? 'never'),
  adapter.capabilities.needsCarrierParcelId === true ? 'by-own-id' : 'by-number',
];

describe('what the search of each carrier can prove (D6139)', () => {
  it.each(CARRIER_ADAPTER_PLUGINS.map((plugin) => [plugin.name, plugin] as const))(
    '%s declares it for each of its companies',
    (_name, plugin) => {
      // Act
      const adapters = adaptersOf(plugin);

      // Assert
      expect(adapters.length).toBeGreaterThan(0);
      expect(adapters.map(lookupOf)).toEqual(adapters.map(() => DECLARED.get(plugin)));
    },
  );
});

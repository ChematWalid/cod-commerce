import type { CarrierAdapterKit } from '@cod/plugin-carriers';
import { formOf } from '../domain/form';
import type { EcotrackSystem } from '../domain/systems';
import { Destinations } from './destinations';
import { EcotrackApi, ecotrackLoginOf } from './ecotrack-api';
import { EcotrackAdapter } from './ecotrack.adapter';
import { ParcelFinder } from './parcel-finder';
import { ParcelValidator } from './parcel-validator';
import { StatusReader } from './status-reader';

/** The adapter of `system` over its own client, whose memory no other system shares. */
export function ecotrackAdapterOf(
  system: string,
  settings: EcotrackSystem,
  kit: Pick<CarrierAdapterKit, 'places' | 'gate' | 'signals' | 'api'>,
  now: () => number = Date.now,
): EcotrackAdapter {
  const { utcOffset } = settings;
  const { places, gate, signals } = kit;
  const api = new EcotrackApi(kit.api({ system, ...ecotrackLoginOf(settings) }));
  return new EcotrackAdapter({
    system,
    form: formOf(settings),
    api,
    destinations: new Destinations({ system, api, places, signals }),
    finder: new ParcelFinder({ api, now }),
    validator: new ParcelValidator({ api, utcOffset }),
    statuses: new StatusReader({ api, utcOffset, now }),
    places,
    gate,
    signals,
  });
}

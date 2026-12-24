import { formOf } from '../domain/form';
import type { CreateGate } from '../domain/ports/create-gate.port';
import type { Places } from '../domain/ports/places.port';
import type { RequestPace } from '../domain/ports/request-pace.port';
import type { EcotrackSystem } from '../domain/systems';
import { Destinations } from './destinations';
import { EcotrackApi } from './ecotrack-api';
import { EcotrackAdapter } from './ecotrack.adapter';
import { ecotrackSignals as signals } from './ecotrack.signals';
import { ParcelFinder } from './parcel-finder';
import { ParcelValidator } from './parcel-validator';
import { StatusReader } from './status-reader';

/** The adapter of `system` over its own client, whose memory no other system shares. */
export function ecotrackAdapterOf(
  system: string,
  settings: EcotrackSystem,
  { places, gate, pace }: { readonly places: Places; readonly gate: CreateGate; readonly pace: RequestPace },
): EcotrackAdapter {
  const now = Date.now;
  const { origin, requestRates, utcOffset } = settings;
  const api = new EcotrackApi({ system, origin, requestRates, signals, pace, now });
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

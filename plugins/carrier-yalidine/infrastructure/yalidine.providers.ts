import type { CreateGate } from '../domain/ports/create-gate.port';
import type { Places } from '../domain/ports/places.port';
import type { RequestPace } from '../domain/ports/request-pace.port';
import type { YalidineSystem } from '../domain/systems';
import { Destinations } from './destinations';
import { PriceReader } from './price-reader';
import { YalidineAdapter } from './yalidine.adapter';
import { YalidineApi } from './yalidine-api';
import { yalidineSignals as signals } from './yalidine.signals';

/** The adapter of `system` over its own client, whose memory no other system shares. */
export function yalidineAdapterOf(
  system: string,
  { baseUrl, requestRates, maxCollect, utcOffset, labelHosts }: YalidineSystem,
  { places, gate, pace }: { readonly places: Places; readonly gate: CreateGate; readonly pace: RequestPace },
): YalidineAdapter {
  const now = Date.now;
  const api = new YalidineApi({ system, baseUrl, requestRates, signals, pace, now });
  const destinations = new Destinations({ system, api, places, signals });
  const prices = new PriceReader({ system, api, destinations, places, signals, now });
  return new YalidineAdapter({ system, api, destinations, prices, gate, maxCollect, utcOffset, labelHosts });
}

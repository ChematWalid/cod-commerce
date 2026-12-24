import type { CarrierAdapterKit, CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import { SYSTEM } from '../domain/constants';
import { ELOGISTIA_SYSTEM } from '../domain/systems';
import { Destinations } from './destinations';
import { ElogistiaAdapter } from './elogistia.adapter';

/** No header signs in: the key is in every path (`signedPathOf`). A pause the carrier asks for is for the key. */
export const ELOGISTIA_LOGIN = {
  headersOf: () => ({}),
  loginOf: ({ credentials }: CarrierAccountView) => credentials['apiKey'] ?? '',
} satisfies Pick<CarrierApiOptions, 'headersOf' | 'loginOf'>;

/** The adapter over the platform's kit. */
export function elogistiaAdapterOf(
  kit: Pick<CarrierAdapterKit, 'api' | 'places' | 'signals' | 'gate'>,
): ElogistiaAdapter {
  const { baseUrl, requestRates, utcOffset, trackingBatch } = ELOGISTIA_SYSTEM;
  const { places, signals, gate } = kit;
  const api = kit.api({ system: SYSTEM, baseUrl, requestRates, ...ELOGISTIA_LOGIN });
  const destinations = new Destinations({ api, places, signals });
  return new ElogistiaAdapter({ api, destinations, places, signals, gate, utcOffset, trackingBatch });
}

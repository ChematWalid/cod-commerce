import type { CarrierAdapterKit, CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import { SYSTEM } from '../domain/constants';
import { ELOGISTIA_SYSTEM } from '../domain/systems';
import { Destinations } from './destinations';
import { ElogistiaAdapter } from './elogistia.adapter';

const keyOf = ({ credentials }: CarrierAccountView): string => credentials['apiKey'] ?? '';

/** The endpoints whose documents call the key `key`; for the others it is `apiKey`. */
const SHORT_KEY = /^(?:getOrders|getMunicipalities|getShippingCost|getAgences)\//;

/** How a request signs in: the carrier takes its key in the query only. */
export const ELOGISTIA_LOGIN = {
  headersOf: () => ({}),
  queryOf: (account: CarrierAccountView, path: string) => ({
    [SHORT_KEY.test(path) ? 'key' : 'apiKey']: keyOf(account),
  }),
  loginOf: keyOf,
} satisfies Pick<CarrierApiOptions, 'headersOf' | 'queryOf' | 'loginOf'>;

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

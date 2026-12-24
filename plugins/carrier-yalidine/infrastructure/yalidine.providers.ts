import {
  CarrierApi,
  type CarrierApiOptions,
  type CarrierPlaces,
  type CarrierWebhookFormat,
  type CreateGate,
} from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import { WEBHOOK_SECRET_FIELD } from '../domain/form';
import type { YalidineSystem } from '../domain/systems';
import { eventsOf, isSigned, SIGNATURE_HEADER, singleEventIdOf, subscriptionTokenOf } from '../domain/webhook';
import { Destinations } from './destinations';
import { PriceReader } from './price-reader';
import { YalidineAdapter } from './yalidine.adapter';

/** What the platform's client is told about Yalidine: both headers sign in, and its limits are per API ID. */
export const YALIDINE_LOGIN = {
  headersOf: ({ credentials }: CarrierAccountView) => ({
    'X-API-ID': credentials['apiId'] ?? '',
    'X-API-TOKEN': credentials['apiToken'] ?? '',
  }),
  loginOf: ({ credentials }: CarrierAccountView) => credentials['apiId'] ?? '',
} satisfies Pick<CarrierApiOptions, 'headersOf' | 'loginOf'>;

/** The adapter of `system`; `kit.api` makes its own client, whose memory no other system shares. */
export function yalidineAdapterOf(
  system: string,
  { baseUrl, requestRates, maxCollect, utcOffset, labelHosts }: YalidineSystem,
  kit: {
    readonly places: CarrierPlaces;
    readonly gate: CreateGate;
    readonly signals: CarrierApiOptions['signals'];
    api(options: Pick<CarrierApiOptions, 'system' | 'baseUrl' | 'requestRates' | 'headersOf' | 'loginOf'>): CarrierApi;
  },
): YalidineAdapter {
  const { places, gate, signals } = kit;
  const api = kit.api({ system, baseUrl, requestRates, ...YALIDINE_LOGIN });
  const destinations = new Destinations({ system, api, places, signals });
  const prices = new PriceReader({ system, api, destinations, places, signals, now: Date.now });
  const limits = { maxCollect, utcOffset, labelHosts };
  return new YalidineAdapter({ system, api, destinations, prices, gate, ...limits, now: Date.now });
}

/** How the platform's webhooks are signed and read. */
export const yalidineWebhooksOf = (adapter: Pick<YalidineAdapter, 'parseWebhook'>): CarrierWebhookFormat => ({
  secretField: WEBHOOK_SECRET_FIELD,
  isSigned: (secret, { headers, rawBody }) => isSigned(secret, rawBody, headers[SIGNATURE_HEADER]),
  eventKeyOf: ({ rawBody }) => singleEventIdOf(rawBody),
  eventsOf: (rawBody) => adapter.parseWebhook(undefined, { rawBody }),
  // Only the numbers are read, so the offset of the carrier's times does not matter.
  trackingNumbersOf: (rawBody) => eventsOf(rawBody, 'Z').events.map(({ trackingNumber }) => trackingNumber),
  subscriptionToken: subscriptionTokenOf,
});

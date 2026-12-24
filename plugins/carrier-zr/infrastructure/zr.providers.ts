import type { CarrierAdapterKit, CarrierApiOptions, CarrierWebhookFormat } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import { WEBHOOK_SECRET_FIELD } from '../domain/form';
import type { ZrSystem } from '../domain/systems';
import { eventsOf, isSigned, webhookIdOf } from '../domain/webhook';
import { Destinations } from './destinations';
import { ParcelCreator } from './parcel-creator';
import { ParcelReader } from './parcel-reader';
import { ParcelValidator } from './parcel-validator';
import { PriceReader } from './price-reader';
import { ZrAdapter } from './zr.adapter';

/** What the platform's client is told about ZR Express: every call wants the key and the account's id. */
export const ZR_LOGIN = {
  headersOf: ({ credentials }: CarrierAccountView) => ({
    'X-Api-Key': credentials['apiKey'] ?? '',
    'X-Tenant': credentials['tenantId'] ?? '',
  }),
} satisfies Pick<CarrierApiOptions, 'headersOf'>;

/** The adapter of `system`, whose clients no other system shares. */
export function zrAdapterOf(
  system: string,
  { baseUrl, requestRates, createRates, maxCollect, volumetricCm3PerKg }: ZrSystem,
  kit: Pick<CarrierAdapterKit, 'places' | 'gate' | 'signals' | 'api'>,
): ZrAdapter {
  const { places, gate, signals } = kit;
  const api = kit.api({ system, baseUrl, requestRates, ...ZR_LOGIN });
  const createApi = kit.api({ system, baseUrl, requestRates: createRates, ...ZR_LOGIN });
  const destinations = new Destinations({ system, api, places, signals });
  const reader = new ParcelReader(api);
  const creator = new ParcelCreator({ api, createApi, destinations, reader, gate, maxCollect });
  const validator = new ParcelValidator(api, reader);
  const prices = new PriceReader({ system, api, destinations, places, signals });
  return new ZrAdapter({ system, api, creator, reader, validator, prices, volumetricCm3PerKg });
}

/** How the carrier's webhooks are signed and read. */
export const zrWebhooksOf = (adapter: Pick<ZrAdapter, 'parseWebhook'>): CarrierWebhookFormat => ({
  secretField: WEBHOOK_SECRET_FIELD,
  isSigned: (secret, request) => isSigned(secret, request, Date.now()),
  eventKeyOf: ({ headers }) => webhookIdOf(headers),
  eventsOf: (rawBody) => adapter.parseWebhook(undefined, { rawBody }),
  trackingNumbersOf: (rawBody) => eventsOf(rawBody).events.map(({ trackingNumber }) => trackingNumber),
});

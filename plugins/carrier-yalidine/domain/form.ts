import type { CarrierField } from '@cod/shared';

/** The key of the secret that signs the carrier's webhooks. */
export const WEBHOOK_SECRET_FIELD = 'webhookSecret';

/** The connect form; every value is on the merchant's Yalidine account. */
export const YALIDINE_FORM = [
  {
    key: 'apiId',
    label: { ar: 'معرّف API', en: 'API ID' },
    group: 'credential',
    kind: 'text',
    required: true,
    maxLength: 100,
  },
  {
    key: 'apiToken',
    label: { ar: 'رمز API', en: 'API token' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
  {
    // Not required: the merchant gets it from the carrier only after giving it our address, which a saved account has.
    key: WEBHOOK_SECRET_FIELD,
    label: { ar: 'رمز Webhook السري', en: 'Webhook secret' },
    group: 'credential',
    kind: 'secret',
    required: false,
    maxLength: 200,
    signsWebhooksOnly: true,
  },
  {
    key: 'departureWilaya',
    label: { ar: 'ولاية الانطلاق', en: 'Departure wilaya' },
    group: 'config',
    kind: 'wilaya',
    required: true,
    maxLength: 2,
  },
] as const satisfies readonly CarrierField[];

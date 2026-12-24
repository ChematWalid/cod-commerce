import type { CarrierField } from '@cod/shared';

/** The key of the secret that signs the carrier's webhooks. */
export const WEBHOOK_SECRET_FIELD = 'webhookSecret';

/** The connect form; every value is on the merchant's ZR Express account. */
export const ZR_FORM = [
  {
    key: 'tenantId',
    label: { ar: 'معرّف API', en: 'API ID' },
    group: 'credential',
    kind: 'text',
    required: true,
    maxLength: 100,
  },
  {
    key: 'apiKey',
    label: { ar: 'مفتاح API', en: 'API key' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 500,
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
] as const satisfies readonly CarrierField[];

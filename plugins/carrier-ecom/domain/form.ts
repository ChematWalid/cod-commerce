import type { CarrierField } from '@cod/shared';

/** The connect form of Ecom Delivery. */
export const ECOM_FORM = [
  {
    key: 'apiKey',
    label: { ar: 'مفتاح API', en: 'API key' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
  {
    key: 'apiToken',
    label: { ar: 'رمز API', en: 'API token' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
] as const satisfies readonly CarrierField[];

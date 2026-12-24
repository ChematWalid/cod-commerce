import type { CarrierField } from '@cod/shared';

/** The connect form; the merchant makes the key on their Elogistia account. */
export const ELOGISTIA_FORM = [
  {
    key: 'apiKey',
    label: { ar: 'مفتاح API', en: 'API key' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
] as const satisfies readonly CarrierField[];

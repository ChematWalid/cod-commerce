import type { CarrierField } from '@cod/shared';

/** The connect form; both values are on the merchant's Maystro account. */
export const MAYSTRO_FORM = [
  {
    key: 'apiToken',
    label: { ar: 'الرمز', en: 'Token' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
  {
    // Not required: an account that has a product already names its store there.
    key: 'storeId',
    label: { ar: 'معرّف المتجر', en: 'Store ID' },
    group: 'config',
    kind: 'text',
    required: false,
    maxLength: 36,
    pattern: '[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}',
  },
] as const satisfies readonly CarrierField[];

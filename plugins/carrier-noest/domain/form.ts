import type { CarrierField } from '@cod/shared';

/** The connect form NOEST will have: both values are on the merchant's NOEST account. */
export const NOEST_FORM = [
  {
    key: 'userGuid',
    label: { ar: 'GUID', en: 'GUID' },
    group: 'credential',
    kind: 'text',
    required: true,
    maxLength: 100,
  },
  {
    key: 'apiToken',
    label: { ar: 'الرمز', en: 'Token' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
] as const satisfies readonly CarrierField[];

import type { CarrierField } from '@cod/shared';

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
    key: 'departureWilaya',
    label: { ar: 'ولاية الانطلاق', en: 'Departure wilaya' },
    group: 'config',
    kind: 'wilaya',
    required: true,
    maxLength: 2,
  },
] as const satisfies readonly CarrierField[];

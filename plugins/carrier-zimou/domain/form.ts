import type { CarrierField } from '@cod/shared';

/** The connect form of Zimou Express. */
export const ZIMOU_FORM = [
  {
    key: 'apiToken',
    label: { ar: 'رمز API', en: 'API token' },
    group: 'credential',
    kind: 'secret',
    required: true,
    maxLength: 200,
  },
] as const satisfies readonly CarrierField[];

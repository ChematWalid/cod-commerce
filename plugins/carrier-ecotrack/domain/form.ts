import type { CarrierField } from '@cod/shared';
import { BASE_URL_FIELD, BASE_URL_PATTERN } from './base-url';
import type { EcotrackSystem } from './systems';

/** The credential every request is signed in with. */
export const TOKEN_FIELD = 'apiToken';
const FIELD_MAX = 200;

const TOKEN: CarrierField = {
  key: TOKEN_FIELD,
  label: { ar: 'رمز API', en: 'API token' },
  group: 'credential',
  kind: 'secret',
  required: true,
  maxLength: FIELD_MAX,
};

const BASE_URL: CarrierField = {
  key: BASE_URL_FIELD,
  label: { ar: 'رابط منصة شركة التوصيل', en: "Address of the carrier's platform" },
  group: 'config',
  kind: 'url',
  required: true,
  maxLength: FIELD_MAX,
  pattern: BASE_URL_PATTERN,
};

/** The connect form: the token, and the address when the system has none of its own. */
export const formOf = ({ origin }: Pick<EcotrackSystem, 'origin'>): readonly CarrierField[] =>
  origin === null ? [BASE_URL, TOKEN] : [TOKEN];

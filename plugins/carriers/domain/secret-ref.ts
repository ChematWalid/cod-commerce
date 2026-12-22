import { CARRIER_LIMITS } from '@cod/shared';

/** The `TenantSecretService` provider of every carrier credential (D5104). */
export const CARRIER_SECRET_PROVIDER = 'carrier';

const FIELD_KEY = `[a-z][A-Za-z0-9]{0,${String(CARRIER_LIMITS.fieldKeyMax - 1)}}`;
/** A connect form field key: it is part of a secret's ref, so it holds no dot. */
export const CARRIER_FIELD_KEY_PATTERN = new RegExp(`^${FIELD_KEY}$`);
/** `<accountId>.<fieldKey>`. */
export const CARRIER_SECRET_REF_PATTERN = new RegExp(`^[1-9][0-9]{0,18}\\.${FIELD_KEY}$`);

/** The ref of one credential of an account. */
export const secretRefOf = (accountId: string, fieldKey: string): string => `${accountId}.${fieldKey}`;

/** The account and field a ref names. */
export function secretRefParts(ref: string): { readonly accountId: string; readonly fieldKey: string } {
  const dot = ref.indexOf('.');
  return { accountId: ref.slice(0, dot), fieldKey: ref.slice(dot + 1) };
}

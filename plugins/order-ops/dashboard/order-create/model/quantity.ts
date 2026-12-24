import { normalizeForSearch } from '@cod/shared';

/** One to three digits: what a quantity may be typed as. */
const WHOLE_QUANTITY = /^\d{1,3}$/;

/** The number typed in a quantity field, Arabic-Indic digits included; null for anything else. */
export const typedQuantityOf = (text: string): number | null => {
  const digits = normalizeForSearch(text);
  return WHOLE_QUANTITY.test(digits) ? Number(digits) : null;
};

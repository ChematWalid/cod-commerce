import { normalizeForSearch, STOCK_QUANTITY_MAX, wholeNumberOf } from '@cod/shared';

export const typedNumberOf = (text: string, max: number = STOCK_QUANTITY_MAX): number | null | undefined =>
  wholeNumberOf(normalizeForSearch(text), max);

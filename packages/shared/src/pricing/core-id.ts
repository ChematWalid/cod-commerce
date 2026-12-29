import { z } from 'zod';
import { INT_COLUMN_MAX } from '../catalog/constants';
import { PRICING_ID_MAX_LENGTH, PRICING_ID_PATTERN } from './constants';
import { invalidQuoteRequest } from './error-codes';

/**
 * Whether `value` spells a Vendure core id (variant, product, collection): a decimal from 1 to `INT_COLUMN_MAX`
 * without leading zeros. A larger id would reach an `integer` column and fail in Postgres instead of at the boundary.
 */
export function isCoreIdText(value: string): boolean {
  return value.length <= PRICING_ID_MAX_LENGTH && PRICING_ID_PATTERN.test(value) && Number(value) <= INT_COLUMN_MAX;
}

/** A variant id of a quote line: a Vendure core id (Postgres `integer`) as a canonical decimal string. */
export const pricingIdSchema = z.string(invalidQuoteRequest).refine(isCoreIdText, invalidQuoteRequest);

/** Core ids in ascending number, whatever their length. */
export const byCoreId = (left: string, right: string): number => Number(left) - Number(right);

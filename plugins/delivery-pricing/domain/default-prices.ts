import { MAX_OVERWEIGHT_ALLOWANCE_KG, MAX_OVERWEIGHT_RATE, MONEY_MAX_DZD, WILAYA_CODES } from '@cod/shared';
import { z } from 'zod';
import pricesData from '../data/default-prices.json';
import type { WilayaRateRow } from './fee-group';

const price = z.number().int().min(0).max(MONEY_MAX_DZD);

/** The platform's default table, `data/default-prices.json`: a wilaya without its prices stops the boot. */
const defaults = z
  .strictObject({
    source: z.string().min(1),
    overweight: z.strictObject({
      charge: z.boolean(),
      allowanceKg: z.number().int().min(0).max(MAX_OVERWEIGHT_ALLOWANCE_KG),
      rate: z.number().int().min(0).max(MAX_OVERWEIGHT_RATE),
    }),
    prices: z.record(z.enum(WILAYA_CODES), z.strictObject({ home: price, desk: price })),
  })
  .parse(pricesData);

export const DEFAULT_PRICES = defaults.prices;
export const DEFAULT_OVERWEIGHT = defaults.overweight;

/** The seeded table's rows: one per wilaya, delivery and desk on, the default as base and no override (D3107). */
export function defaultRates(): WilayaRateRow[] {
  return WILAYA_CODES.map((provinceCode) => ({
    provinceCode,
    baseHome: DEFAULT_PRICES[provinceCode].home,
    baseDesk: DEFAULT_PRICES[provinceCode].desk,
    overrideHome: null,
    overrideDesk: null,
    deliveryEnabled: true,
    deskEnabled: true,
  }));
}

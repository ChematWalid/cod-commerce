import { z } from 'zod';
import { PLATFORM_CURRENCY_CODE } from '../platform/platform-defaults';
import { type WalletCurrency, walletCurrencySchema } from './currencies';
import { daySchema, once, pageFields } from './fields';
import { DZD_PER_100_MAX } from './limits';
import type { MemberNamesView } from './members';

const PARTS_PER_RATE = 10_000n;
const HALF = 5_000n;

/** `cents` of a foreign currency, 0 or more, in whole DZD at `dzdPer100` DZD for 100 units, half rounded up. */
export const dzdOf = (cents: number, dzdPer100: number): number =>
  Number((BigInt(cents) * BigInt(dzdPer100) + HALF) / PARTS_PER_RATE);

/** {@link dzdOf} in SQL, a `bigint`. */
export const dzdSql = (centsSql: string, dzdPer100Sql: string): string =>
  `CAST(div(CAST(${centsSql} AS numeric) * ${dzdPer100Sql} + ${String(HALF)}, ${String(PARTS_PER_RATE)}) AS bigint)`;

/** `dzdPer100` is what 100 units are worth from `validFrom` on: 24550 for 245.50 DZD a dollar. */
export const exchangeRateBodySchema = z.strictObject({
  currency: walletCurrencySchema.refine((currency) => currency !== PLATFORM_CURRENCY_CODE),
  dzdPer100: z.int().min(1).max(DZD_PER_100_MAX),
  validFrom: daySchema,
  ...once,
});

export const exchangeRatesQuerySchema = z.strictObject(pageFields);

export interface ExchangeRateView {
  readonly id: string;
  readonly currency: WalletCurrency;
  readonly dzdPer100: number;
  readonly validFrom: string;
  readonly actorId: string | null;
  readonly createdAt: string;
}

export interface ExchangeRatesView {
  /** The latest day first; of two for one day the newer counts, and comes first. */
  readonly rows: readonly ExchangeRateView[];
  readonly nextCursor: string | null;
  readonly members: MemberNamesView;
}

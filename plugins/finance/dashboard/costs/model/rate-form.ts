import {
  type ExchangeRateView,
  FINANCE_ROUTES,
  formatAmount,
  HOME_CURRENCY,
  WALLET_CURRENCY_DECIMALS,
  type WalletCurrency,
} from '@cod/shared';
import { typedAmountOf } from '../../model/amount';
import type { Write } from '../../model/write';
import { amountProblemOf, problemsIn } from './cost-form';

const DZD_PER_UNIT_DECIMALS = 2;

export const FOREIGN_CURRENCIES = (Object.keys(WALLET_CURRENCY_DECIMALS) as WalletCurrency[]).filter(
  (currency) => currency !== HOME_CURRENCY,
);

export interface RateForm {
  readonly currency: WalletCurrency;
  readonly rate: string;
  readonly validFrom: string;
}

export type RateProblems = Partial<Record<'rate' | 'validFrom', string>>;

export function readRate({ currency, rate, validFrom }: RateForm): {
  readonly write: Write;
  readonly problems: RateProblems;
} {
  const dzdPer100 = typedAmountOf(rate, currency);
  return {
    problems: problemsIn({
      rate: amountProblemOf(dzdPer100) === undefined ? undefined : 'finance.rate-needed',
      validFrom: validFrom === '' ? 'finance.day-needed' : undefined,
    }),
    write: { path: FINANCE_ROUTES.exchangeRates, body: { currency, dzdPer100: dzdPer100 ?? 0, validFrom } },
  };
}

export function rateTextOf(dzdPer100: number, language: string): string {
  const digits = String(dzdPer100).padStart(DZD_PER_UNIT_DECIMALS + 1, '0');
  const end = digits.length - DZD_PER_UNIT_DECIMALS;
  return `${formatAmount(Number(digits.slice(0, end)), language)}.${digits.slice(end)}`;
}

export const earliestRateDay = (
  currency: WalletCurrency,
  rates: readonly Pick<ExchangeRateView, 'currency'>[],
  { today, mayChangePast }: { readonly today: string; readonly mayChangePast: boolean },
): string | undefined => (mayChangePast || !rates.some((rate) => rate.currency === currency) ? undefined : today);

import { AD_PLATFORMS, type AdPlatform, FINANCE_ERROR_CODES, HOME_CURRENCY, type WalletCurrency } from '@cod/shared';
import { typedAmountOf } from '../../model/amount';
import { FinanceApiError } from '../../model/errors';
import { type CostFor, FOR_THE_BUSINESS, scopeBodyOf } from './cost-for';
import { amountProblemOf, problemsIn } from './cost-form';

export const NO_AD = 'none';

export interface AdSpendForm {
  readonly platform: AdPlatform;
  readonly currency: WalletCurrency;
  readonly amount: string;
  readonly spentOn: string;
  readonly walletId: string;
  readonly costFor: CostFor;
  readonly adId: string;
  readonly note: string;
}

export const AD_PLATFORM_KEYS: readonly AdPlatform[] = AD_PLATFORMS.map(({ key }) => key);

export const emptyAdSpendOn = (today: string): AdSpendForm => ({
  ...{ platform: 'meta', currency: HOME_CURRENCY, amount: '', spentOn: today, walletId: '', adId: NO_AD, note: '' },
  costFor: FOR_THE_BUSINESS,
});

export const platformLabelOf = (platform: AdPlatform, language: string): string =>
  AD_PLATFORMS.find(({ key }) => key === platform)?.label[language.startsWith('ar') ? 'ar' : 'en'] ?? platform;

export type AdSpendProblems = Partial<Record<'amount' | 'spentOn' | 'wallet', string>>;

export function readAdSpend(form: AdSpendForm, walletId: string | null | undefined) {
  const { platform, currency, spentOn, costFor, adId } = form;
  const amount = typedAmountOf(form.amount, currency);
  const note = form.note.trim();
  const problems: AdSpendProblems = problemsIn({
    amount: amountProblemOf(amount),
    spentOn: spentOn === '' ? 'finance.day-needed' : undefined,
    wallet: walletId === undefined ? 'finance.wallet-needed' : undefined,
  });
  const body = {
    ...{ platform, currency, amount: amount ?? 0, spentOn },
    ...scopeBodyOf(costFor),
    ...(costFor.product === null || adId === NO_AD ? {} : { adId }),
    ...(typeof walletId === 'string' ? { walletId } : {}),
    ...(note === '' ? {} : { note }),
  };
  return { body, problems };
}

export const isRateMissing = (error: unknown): boolean =>
  error instanceof FinanceApiError && error.code === FINANCE_ERROR_CODES.RATE_MISSING;

import { BUSINESS_TIME_ZONE, HOME_CURRENCY, isolateLtr, separatorOf, sizeOf, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import { useCallback } from 'react';

/** Amounts, days of the business and lists as text for a sentence. */
export function useFormats() {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const money = useCallback(
    (amount: string | number, currency: WalletCurrency = HOME_CURRENCY): string =>
      isolateLtr(sizeOf(amount, currency, i18n.locale)),
    [i18n],
  );
  const day = useCallback(
    (at: string): string => formatDate(at, { dateStyle: 'medium', timeZone: BUSINESS_TIME_ZONE }),
    [formatDate],
  );
  const list = useCallback((names: readonly string[]): string => names.join(separatorOf(i18n.locale)), [i18n]);
  return { money, day, list, language: i18n.locale };
}

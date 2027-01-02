import { useSay } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, isolateLtr, separatorOf, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import { useCallback } from 'react';
import { HOME_CURRENCY, sizeOf } from '../model/amount';
import { archivedWalletWordsOf, errorWordsOf, givenElsewhereWordsOf } from '../model/errors';

export function useWords() {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const say = useSay();
  const money = useCallback(
    (amount: string | number, currency: WalletCurrency = HOME_CURRENCY): string =>
      isolateLtr(sizeOf(amount, currency, i18n.locale)),
    [i18n],
  );
  const sayError = useCallback(
    (error: unknown): string =>
      say(givenElsewhereWordsOf(error, money) ?? archivedWalletWordsOf(error) ?? errorWordsOf(error)),
    [say, money],
  );
  const day = useCallback(
    (at: string): string => formatDate(at, { dateStyle: 'medium', timeZone: BUSINESS_TIME_ZONE }),
    [formatDate],
  );
  const list = useCallback((names: readonly string[]): string => names.join(separatorOf(i18n.locale)), [i18n]);
  return { say, sayError, money, day, list, language: i18n.locale };
}

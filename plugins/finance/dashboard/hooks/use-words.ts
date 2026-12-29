import { isolateLtr, type WalletCurrency } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useLocalFormat } from '@vendure/dashboard';
import { useCallback } from 'react';
import { HOME_CURRENCY, sizeOf } from '../model/amount';
import { errorWordsOf } from '../model/errors';
import type { Words } from '../model/words';

export function useWords() {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const say = useCallback(({ id, values }: Words): string => i18n._(id, values), [i18n]);
  const sayError = useCallback((error: unknown): string => say(errorWordsOf(error)), [say]);
  const money = useCallback(
    (amount: string | number, currency: WalletCurrency = HOME_CURRENCY): string =>
      isolateLtr(sizeOf(amount, currency, i18n.locale)),
    [i18n],
  );
  const day = useCallback((at: string): string => formatDate(at, { dateStyle: 'medium' }), [formatDate]);
  return { say, sayError, money, day, language: i18n.locale };
}

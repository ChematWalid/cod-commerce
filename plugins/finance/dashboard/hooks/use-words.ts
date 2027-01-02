import { useFormats, useSay } from '@cod/plugin-merchant-shell/shell-api';
import { useCallback } from 'react';
import { archivedWalletWordsOf, errorWordsOf, givenElsewhereWordsOf } from '../model/errors';

export function useWords() {
  const formats = useFormats();
  const { money } = formats;
  const say = useSay();
  const sayError = useCallback(
    (error: unknown): string =>
      say(givenElsewhereWordsOf(error, money) ?? archivedWalletWordsOf(error) ?? errorWordsOf(error)),
    [say, money],
  );
  return { ...formats, say, sayError };
}

import { useLingui } from '@lingui/react';
import { useCallback } from 'react';
import { errorWordsOf } from '../model/errors';
import type { Words } from '../model/words';

export function useWords() {
  const { i18n } = useLingui();
  const say = useCallback(({ id, values }: Words): string => i18n._(id, values), [i18n]);
  const sayError = useCallback((error: unknown): string => say(errorWordsOf(error, i18n.locale)), [say, i18n]);
  return { say, sayError, language: i18n.locale };
}

import { useSay } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useCallback } from 'react';
import { errorWordsOf } from '../model/errors';

export function useWords() {
  const { i18n } = useLingui();
  const say = useSay();
  const sayError = useCallback((error: unknown): string => say(errorWordsOf(error, i18n.locale)), [say, i18n]);
  return { say, sayError, language: i18n.locale };
}

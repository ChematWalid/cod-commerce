import type { Words } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useCallback } from 'react';

/** Puts {@link Words} into the display language. */
export function useSay() {
  const { i18n } = useLingui();
  return useCallback(({ id, values }: Words): string => i18n._(id, values), [i18n]);
}

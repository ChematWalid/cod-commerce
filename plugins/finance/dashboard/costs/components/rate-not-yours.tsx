import { ErrorText } from '@cod/plugin-merchant-shell/shell-api';
import { permissionNameOf, type PermissionKey } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useWords } from '../../hooks/use-words';

interface RateNotYoursProps {
  readonly day: string;
  readonly neededKey: PermissionKey;
}

export function RateNotYours({ day, neededKey }: RateNotYoursProps): ReactNode {
  const { i18n } = useLingui();
  const words = useWords();
  const permission = permissionNameOf(neededKey, i18n.locale);
  return <ErrorText>{i18n._('finance.rate-not-yours', { day: words.day(day), permission })}</ErrorText>;
}

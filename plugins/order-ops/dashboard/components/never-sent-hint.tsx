import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

export function NeverSentHint({ count }: { readonly count: number }): ReactNode {
  const { i18n } = useLingui();
  if (count === 0) return null;
  return <p className="text-sm">{i18n._('order-ops.cancel-never-sent-hint', { count })}</p>;
}

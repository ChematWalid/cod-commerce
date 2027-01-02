import type { RefundView } from '@cod/shared';
import type { ReactNode } from 'react';
import { useWords } from '../hooks/use-words';
import { elsewhereWordsOf } from '../model/due-entries';

export function RefundElsewhere({ refund }: { readonly refund: RefundView }): ReactNode {
  const { say, money } = useWords();
  const words = elsewhereWordsOf(refund, money);
  return words === undefined ? null : <span className="cod-text-warning text-sm">{say(words)}</span>;
}

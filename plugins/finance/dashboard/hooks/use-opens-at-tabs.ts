import { useEffect, useRef, useState } from 'react';
import { WIDER_THAN_A_PHONE } from '../constants';
import type { FinanceSearch } from '../model/finance-search';
import { useIsRereading } from '../queries';

export function useOpensAtTabs({ tab }: Pick<FinanceSearch, 'tab'>) {
  const tabs = useRef<HTMLDivElement>(null);
  const [isAsked] = useState(tab !== undefined && tab !== 'wallets');
  const isReading = useIsRereading();
  const progress = useRef({ hasRead: false, isDone: false });
  useEffect(() => {
    const { hasRead, isDone } = progress.current;
    if (!isAsked || isDone || window.matchMedia(WIDER_THAN_A_PHONE).matches) return;
    tabs.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    progress.current = { hasRead: hasRead || isReading, isDone: hasRead && !isReading };
  }, [isAsked, isReading]);
  return tabs;
}

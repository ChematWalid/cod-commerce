import { useEffect, useRef } from 'react';
import { WIDER_THAN_A_PHONE } from '../constants';
import type { FinanceSearch } from '../model/finance-search';
import { useIsRereading } from '../queries';

const MOVES_OF_THE_READER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

export function useOpensAtTabs({ tab }: Pick<FinanceSearch, 'tab'>) {
  const tabs = useRef<HTMLDivElement>(null);
  const isReading = useIsRereading();
  const progress = useRef({ hasRead: false, isDone: tab === undefined || tab === 'wallets' });
  useEffect(() => {
    const stop = new AbortController();
    const leaveToReader = (): void => {
      progress.current.isDone = true;
      stop.abort();
    };
    for (const move of MOVES_OF_THE_READER) {
      window.addEventListener(move, leaveToReader, { passive: true, signal: stop.signal });
    }
    return () => {
      stop.abort();
    };
  }, []);
  useEffect(() => {
    const { hasRead, isDone } = progress.current;
    if (isDone) return;
    if (!window.matchMedia(WIDER_THAN_A_PHONE).matches) {
      tabs.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    progress.current = { hasRead: hasRead || isReading, isDone: hasRead && !isReading };
  }, [isReading]);
  return tabs;
}

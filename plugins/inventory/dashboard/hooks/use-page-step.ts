import { useEffect } from 'react';
import { FIRST_PAGE, type PagePosition, type PageStep, pageStepOf } from '../model/url-state';
import type { SearchState } from './use-search-state';

interface ShownList {
  readonly data: { readonly items: readonly unknown[] } | undefined;
  readonly isFetching: boolean;
  readonly isPlaceholderData: boolean;
}

export function usePageStep(list: ShownList, { search, change }: SearchState<PagePosition>): PageStep {
  const { data, isFetching, isPlaceholderData: isPlaceholder } = list;
  const step = pageStepOf(search, { count: data?.items.length ?? 0, isFetching, isPlaceholder });
  const isPastTheEnd = data !== undefined && step === 'first-page';
  useEffect(() => {
    if (isPastTheEnd) change(FIRST_PAGE, { replace: true });
  }, [isPastTheEnd, change]);
  return step;
}

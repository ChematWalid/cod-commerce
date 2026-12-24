import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import {
  parseReturnsSearch,
  type ReturnsSearchState,
  searchOf,
  withChange,
  withoutFilters,
} from '../model/returns-search';

export type ChangeSearch = (change: Partial<ReturnsSearchState>, options?: { readonly replace?: boolean }) => void;

/** The page's state, kept in its URL; `replace` keeps typing out of the browser history. */
export function useReturnsSearch(): { search: ReturnsSearchState; change: ChangeSearch; clear: () => void } {
  const raw: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const search = useMemo(() => parseReturnsSearch(raw), [raw]);
  const change = useCallback<ChangeSearch>(
    (patch, options = {}) => {
      void navigate({ to: '.', search: searchOf(withChange(search, patch)), replace: options.replace });
    },
    [navigate, search],
  );
  const clear = useCallback(() => {
    void navigate({ to: '.', search: searchOf(withoutFilters(search)) });
  }, [navigate, search]);
  return { search, change, clear };
}

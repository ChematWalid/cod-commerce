import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { type FinanceSearch, paramsOf, parseFinanceSearch } from '../model/finance-search';

export type ChangeSearch = (change: Partial<FinanceSearch>) => void;

export interface SearchState {
  readonly search: FinanceSearch;
  readonly change: ChangeSearch;
}

export function useFinanceSearch(): SearchState {
  const raw: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const search = useMemo(() => parseFinanceSearch(raw), [raw]);
  const change = useCallback<ChangeSearch>(
    (patch) => void navigate({ to: '.', search: paramsOf({ ...search, ...patch }) }),
    [navigate, search],
  );
  return { search, change };
}

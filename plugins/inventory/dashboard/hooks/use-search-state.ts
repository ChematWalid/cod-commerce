import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { parseMissingSearch } from '../model/missing-search';
import { parseMovementsSearch } from '../model/movements-search';
import { parseStockSearch } from '../model/stock-search';
import { type PagePosition, paramsOf, withChange } from '../model/url-state';

export type ChangeSearch<S> = (change: Partial<S>, options?: { readonly replace?: boolean }) => void;

export interface SearchState<S> {
  readonly search: S;
  readonly change: ChangeSearch<S>;
}

type Parse<S> = (raw: Readonly<Record<string, unknown>>) => S;

function useSearchState<S extends PagePosition>(parse: Parse<S>): SearchState<S> {
  const raw: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const search = useMemo(() => parse(raw), [parse, raw]);
  const change = useCallback<ChangeSearch<S>>(
    (patch, { replace } = {}) => {
      void navigate({ to: '.', search: paramsOf(withChange(search, patch)), replace });
    },
    [navigate, search],
  );
  return { search, change };
}

export const useStockSearch = () => useSearchState(parseStockSearch);
export const useMovementsSearch = () => useSearchState(parseMovementsSearch);
export const useMissingSearch = () => useSearchState(parseMissingSearch);

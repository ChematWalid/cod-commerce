import { urlParamsOf } from '@cod/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

export type ChangeUrl<S> = (change: Partial<S>, options?: { readonly replace?: boolean }) => void;

export interface UrlState<S> {
  readonly search: S;
  readonly change: ChangeUrl<S>;
}

/** A page's state kept in its address; `parse` and `merge` stand outside the component. */
export function useUrlState<S extends object>(
  parse: (raw: Readonly<Record<string, unknown>>) => S,
  merge: (state: S, change: Partial<S>) => S,
): UrlState<S> {
  const raw: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const search = useMemo(() => parse(raw), [parse, raw]);
  const change = useCallback<ChangeUrl<S>>(
    (patch, { replace } = {}) => {
      void navigate({ to: '.', search: urlParamsOf(merge(search, patch)), replace });
    },
    [merge, navigate, search],
  );
  return { search, change };
}

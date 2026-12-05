import type { OrderListQuery } from '@cod/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { parseOrderListSearch, searchOf, withListChange, withoutFilters } from '../model/order-list-search';

/** What a change to the list state does to the browser history: typing replaces, the rest can be stepped back. */
export interface ListChangeOptions {
  readonly replace?: boolean;
}

/**
 * The orders list state, kept in the page URL so every view is a link (D4214). Invalid params read as the defaults;
 * a change writes the URL and the list follows it.
 */
export function useOrderListSearch(): {
  readonly query: OrderListQuery;
  readonly change: (change: Partial<OrderListQuery>, options?: ListChangeOptions) => void;
  /** Back to the tab alone: search and filters off. */
  readonly clear: () => void;
} {
  const raw: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const query = useMemo(() => parseOrderListSearch(raw), [raw]);
  const change = useCallback(
    (patch: Partial<OrderListQuery>, options: ListChangeOptions = {}) => {
      void navigate({ to: '.', search: searchOf(withListChange(query, patch)), replace: options.replace });
    },
    [navigate, query],
  );
  const clear = useCallback(() => {
    void navigate({ to: '.', search: searchOf(withoutFilters(query)) });
  }, [navigate, query]);
  return { query, change, clear };
}

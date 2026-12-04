import type { SpamPage, SpamSummaryView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, toast } from '@vendure/dashboard';
import { queryOf, spamRequest } from './api';
import { SPAM_QUERY_KEY } from './constants';
import { errorMessageIdOf } from './model/errors';

/**
 * A spam list read page by page ("Show more"): keyset pages of `path`, newest first. The rows shown stay while a new
 * filter loads (issue 491); `enabled` false keeps a hidden view from fetching.
 */
export function useSpamPages<T>(
  path: string,
  params: Readonly<Record<string, string | undefined>> = {},
  enabled = true,
) {
  return useInfiniteQuery({
    enabled,
    queryKey: [...SPAM_QUERY_KEY, path, params],
    queryFn: ({ pageParam }) => spamRequest<SpamPage<T>>(`${path}${queryOf({ ...params, after: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextAfter ?? undefined,
    placeholderData: keepPreviousData,
  });
}

/** Held submits per store of the caller (`GET /spam/summary`). */
export function useSpamSummary() {
  return useQuery({
    queryKey: [...SPAM_QUERY_KEY, 'summary'],
    queryFn: () => spamRequest<SpamSummaryView>('/spam/summary'),
  });
}

const STORE_NAMES_QUERY = 'query SpamStoreNames { switchableStores { stores { id name } } }';

interface StoreNamesAnswer {
  readonly switchableStores: { readonly stores: readonly { readonly id: string; readonly name: string }[] };
}

/** The names of the caller's stores, by id, for the store filter and the rows. */
export function useStoreNames(): ReadonlyMap<string, string> {
  const { data } = useQuery({
    queryKey: [...SPAM_QUERY_KEY, 'store-names'],
    queryFn: () => api.query<StoreNamesAnswer>(STORE_NAMES_QUERY),
  });
  return new Map((data?.switchableStores.stores ?? []).map((store) => [store.id, store.name]));
}

/** One write of the spam API. */
export interface SpamWrite {
  readonly path: string;
  readonly method: 'POST' | 'PUT' | 'DELETE';
  readonly body?: unknown;
}

/** Runs spam writes: every spam read refetches after one, and a refusal shows as a toast saying what happened. */
export function useSpamWrite<Answer = unknown>() {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, body }: SpamWrite) => spamRequest<Answer>(path, method, body),
    onError: (error) => {
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: SPAM_QUERY_KEY }),
  });
}

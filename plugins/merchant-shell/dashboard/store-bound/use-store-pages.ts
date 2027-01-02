import { skipToken, useInfiniteQuery } from '@tanstack/react-query';
import type { ApiRequestOptions } from '../model/api-request';
import type { StoreScope } from '../model/types';
import { fetchForStore, retriesStoreSwitch } from './store-fetch';
import { readRequestToken } from './store-query';

interface StorePages {
  readonly scope: StoreScope | null;
  readonly queryKey: readonly string[];
  readonly request: <T>(path: string, options?: ApiRequestOptions) => Promise<T>;
  readonly path: string;
  readonly params?: Readonly<Record<string, string>>;
  /** Read again from the first page when this changes. */
  readonly asOf?: string;
}

/** A keyset list of the open store's business, one page after the other. */
export const useStorePages = <P extends { readonly nextCursor: string | null }>(asked: StorePages) => {
  const { scope, queryKey, request, path, params = {}, asOf = '' } = asked;
  return useInfiniteQuery({
    queryKey: [...queryKey, path, scope?.storeId ?? null, params, asOf],
    queryFn:
      scope === null
        ? skipToken
        : ({ pageParam }: { readonly pageParam: string | null }) =>
            fetchForStore(scope.channelToken, readRequestToken, () =>
              request<P>(path, { params: { ...params, ...(pageParam === null ? {} : { cursor: pageParam }) } }),
            ),
    initialPageParam: null as string | null,
    getNextPageParam: ({ nextCursor }: P) => nextCursor,
    placeholderData: undefined,
    retry: retriesStoreSwitch,
    networkMode: 'always',
  });
};

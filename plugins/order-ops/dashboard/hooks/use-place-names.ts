import type { Province } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ordersRequest } from '../api';
import { PROVINCES_QUERY_KEY } from '../constants';
import { placeNameOf } from '../model/order-list-view';

/** Geo reference data never changes while the page is open. */
const FOREVER = Number.POSITIVE_INFINITY;

/** The names a list shows for the wilayas and communes of its rows. */
export interface PlaceLookups {
  readonly wilayaNames: ReadonlyMap<string, string>;
  /** True until the wilayas are read, or their read failed. */
  readonly wilayasPending: boolean;
  readonly communeNames: ReadonlyMap<number, string>;
}

/**
 * Wilaya names from `GET /provinces` and the communes of the wilayas on the page from `GET /provinces/code/:code`
 * (public reference data, cached for the session). Until they load, or if they fail, the rows show the codes.
 */
export function usePlaceNames(wilayaCodes: readonly string[]): PlaceLookups {
  const { i18n } = useLingui();
  const locale = i18n.locale;
  const provinces = useQuery({
    queryKey: PROVINCES_QUERY_KEY,
    queryFn: ({ signal }) => ordersRequest<readonly Province[]>('/provinces', {}, signal),
    staleTime: FOREVER,
  });
  const communeNames = useQueries({
    queries: wilayaCodes.map((code) => ({
      queryKey: [...PROVINCES_QUERY_KEY, code],
      queryFn: ({ signal }: { readonly signal: AbortSignal }) =>
        ordersRequest<Province>(`/provinces/code/${code}`, {}, signal),
      staleTime: FOREVER,
    })),
    combine: (results) =>
      new Map(
        results.flatMap((result) =>
          (result.data?.towns ?? []).map((town) => [town.codeOns, placeNameOf(town, locale)] as const),
        ),
      ),
  });
  const wilayaNames = new Map((provinces.data ?? []).map((province) => [province.code, placeNameOf(province, locale)]));
  return { wilayaNames, wilayasPending: provinces.isPending, communeNames };
}

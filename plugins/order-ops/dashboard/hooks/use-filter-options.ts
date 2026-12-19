import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { ordersRequest } from '../api';
import {
  FILTER_MEMBERS_QUERY_KEY,
  FILTER_OFFERS_LIMIT,
  FILTER_OFFERS_QUERY_KEY,
  FILTER_PRODUCTS_LIMIT,
  FILTER_PRODUCTS_QUERY_KEY,
} from '../constants';
import type { OfferOptionDto, ProductOptionDto } from '../dto';
import type { MemberOption } from '../model/order-filters';

const MEMBERS_QUERY = `query OrderOpsFilterMembers { teamMembers { items { administratorId name email } } }`;

/**
 * The offers of the active store for the offer filter. Reading them needs `offers.view`, which an agent may lack: the
 * query then fails and the answer stays `undefined`, so the panel hides the filter (minor 7).
 */
export function useOfferOptions(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      FILTER_OFFERS_QUERY_KEY,
      scope,
      async () =>
        (
          await ordersRequest<{ readonly items: readonly OfferOptionDto[] }>('/offers', {
            take: String(FILTER_OFFERS_LIMIT),
          })
        ).items,
    ),
  );
}

/**
 * The team for the assignee filter (`team.members.view`). A caller without it gets `undefined`, and the filter
 * offers Me and Unassigned alone. shortcut: first page of members only, a team beyond one page needs a search box.
 */
export function useMemberOptions(scope: StoreScope | null) {
  return useQuery(
    storeQuery(
      FILTER_MEMBERS_QUERY_KEY,
      scope,
      async (): Promise<readonly MemberOption[]> =>
        (await api.query<{ readonly teamMembers: { readonly items: readonly MemberOption[] } }>(MEMBERS_QUERY))
          .teamMembers.items,
    ),
  );
}

/** Products of the active store matching `text` (`catalog.products.view`); nothing is asked for blank text. */
export function useProductMatches(scope: StoreScope | null, text: string) {
  return useQuery({
    ...storeQuery(
      FILTER_PRODUCTS_QUERY_KEY,
      scope,
      async () =>
        (
          await ordersRequest<{ readonly items: readonly ProductOptionDto[] }>('/catalog/products', {
            q: text,
            take: String(FILTER_PRODUCTS_LIMIT),
          })
        ).items,
      { text },
    ),
    enabled: text !== '',
  });
}

/** The title of the product the filter names, for its chip; `undefined` when unreadable (the chip shows the id). */
export function useProductTitle(scope: StoreScope | null, productId: string | undefined) {
  return useQuery({
    ...storeQuery(
      FILTER_PRODUCTS_QUERY_KEY,
      scope,
      async () => (await ordersRequest<ProductOptionDto>(`/catalog/products/${productId ?? ''}`)).title,
      { productId },
    ),
    enabled: productId !== undefined,
  });
}

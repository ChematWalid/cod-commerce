import type {
  CustomerBlockBody,
  CustomerBlockView,
  CustomerDetailView,
  CustomerListPage,
  CustomerNoteView,
  CustomerUnblockView,
  Province,
} from '@cod/shared';
import { useIsStoreChosen } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, toast } from '@vendure/dashboard';
import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { customersRequest, queryOf } from './api';
import { CUSTOMERS_QUERY_KEY } from './constants';
import { errorMessageIdOf } from './model/errors';

/** One page of the list, its filters in a POST body so a phone search stays out of the URL; the rows shown stay while a new filter loads. */
export function useCustomers(params: Readonly<Record<string, string | undefined>>) {
  return useQuery({
    queryKey: [...CUSTOMERS_QUERY_KEY, 'list', params],
    queryFn: () => customersRequest<CustomerListPage>('/customers/search', 'POST', params),
    placeholderData: keepPreviousData,
  });
}

/** One customer and a page of their orders. */
export function useCustomer(id: string, ordersPage: number) {
  const isStoreChosen = useIsStoreChosen();
  return useQuery({
    queryKey: [...CUSTOMERS_QUERY_KEY, 'detail', id, ordersPage],
    queryFn: () =>
      customersRequest<CustomerDetailView>(`/customers/${id}${queryOf({ ordersPage: String(ordersPage) })}`),
    placeholderData: keepPreviousData,
    enabled: isStoreChosen,
    retry: false,
  });
}

const STORE_NAMES_QUERY = 'query CustomersStoreNames { switchableStores { stores { id name } } }';

interface StoreNamesAnswer {
  readonly switchableStores: { readonly stores: readonly { readonly id: string; readonly name: string }[] };
}

/** The caller's stores, for the store filter. */
export function useStores(): readonly { readonly id: string; readonly name: string }[] {
  const { data } = useQuery({
    queryKey: [...CUSTOMERS_QUERY_KEY, 'stores'],
    queryFn: () => api.query<StoreNamesAnswer>(STORE_NAMES_QUERY),
  });
  return data?.switchableStores.stores ?? [];
}

/**
 * The communes of a wilaya by ONS code, from the public geo reference data (cached): the customer record stores the
 * code only. Names are in the shown language; the code stands in until they load.
 */
export function useCommuneNames(wilayaCode: string | null, locale: string): ReadonlyMap<number, string> {
  const { data } = useQuery({
    queryKey: [...CUSTOMERS_QUERY_KEY, 'communes', wilayaCode],
    enabled: wilayaCode !== null,
    staleTime: Infinity,
    queryFn: async () => {
      const response = await fetch(`${getApiBaseUrl()}/provinces/code/${String(wilayaCode)}`);
      if (!response.ok) throw new Error('geo');
      return (await response.json()) as Province;
    },
  });
  const arabic = locale.split(/[-_]/)[0] === 'ar';
  return new Map((data?.towns ?? []).map((town) => [town.codeOns, arabic ? town.arabicName : town.name]));
}

type Write =
  | { readonly kind: 'note'; readonly id: string; readonly internalNote: string }
  | { readonly kind: 'block'; readonly id: string; readonly body: CustomerBlockBody }
  | { readonly kind: 'unblock'; readonly id: string };

type Answer = CustomerNoteView | CustomerBlockView | CustomerUnblockView;

const runWrite = (write: Write): Promise<Answer> => {
  if (write.kind === 'note') {
    return customersRequest<CustomerNoteView>(`/customers/${write.id}`, 'PATCH', { internalNote: write.internalNote });
  }
  if (write.kind === 'block') {
    return customersRequest<CustomerBlockView>(`/customers/${write.id}/block`, 'POST', write.body);
  }
  return customersRequest<CustomerUnblockView>(`/customers/${write.id}/unblock`, 'POST');
};

/** Runs a customers write: every customers read refetches after it, and a refusal shows as a toast. */
export function useCustomersWrite() {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: runWrite,
    onError: (error) => {
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: CUSTOMERS_QUERY_KEY }),
  });
}

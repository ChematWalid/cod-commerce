import { useLingui } from '@lingui/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, toast } from '@vendure/dashboard';
import { PRODUCTS_QUERY_KEY } from '../constants';
import { listErrorMessageId } from '../model/list-view';
import { type SoldOutOrdersCommand, soldOutOrdersMessageOf, type SoldOutOrdersResult } from '../model/sold-out-view';
import { sendForStore } from '../model/store-bound-fetch';
import { readRequestToken, type StoreScope } from '../queries';

const DOCUMENTS: Readonly<Record<SoldOutOrdersCommand, string>> = {
  stop: `mutation CatalogStopSoldOutOrders($input: CatalogSoldOutOrdersInput!) {
    result: stopCatalogSoldOutOrders(input: $input) { changed { productId } notSoldOut } }`,
  resume: `mutation CatalogResumeSoldOutOrders($input: CatalogSoldOutOrdersInput!) {
    result: resumeCatalogSoldOutOrders(input: $input) { changed { productId } notSoldOut } }`,
};

export function useSoldOutOrders(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (command: SoldOutOrdersCommand) =>
      (await sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        api.mutate(DOCUMENTS[command], { input: { productIds: [] } }),
      )) as { readonly result: SoldOutOrdersResult },
    onSuccess: async ({ result }, command) => {
      const { tone, id, values } = soldOutOrdersMessageOf(command, result);
      toast[tone](i18n._(id, { ...values }));
      await queryClient.invalidateQueries({ queryKey: PRODUCTS_QUERY_KEY });
    },
    onError: (error: unknown) => {
      toast.error(i18n._(listErrorMessageId(error)));
    },
  });
}

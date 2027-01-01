import { type StoreScope, useSettled } from '@cod/plugin-merchant-shell/shell-api';
import { type CollectionPreviewView, FINANCE_ROUTES } from '@cod/shared';
import { skipToken, useQuery } from '@tanstack/react-query';
import { sendWrite } from '../api';
import { COLLECTION_PREVIEW_QUERY_KEY, TYPING_DELAY_MS } from '../constants';
import type { CollectionDraft } from '../model/collection-form';

export function useCollectionPreview(
  scope: StoreScope | null,
  draft: CollectionDraft | null,
  onRefused: (error: unknown) => void,
) {
  const typed = JSON.stringify(draft);
  const settled = useSettled(typed, TYPING_DELAY_MS);
  const preview = useQuery({
    queryKey: [...COLLECTION_PREVIEW_QUERY_KEY, scope?.storeId ?? null, settled],
    queryFn:
      settled === 'null'
        ? skipToken
        : () =>
            sendWrite<CollectionPreviewView>(scope, {
              path: FINANCE_ROUTES.collectionPreview,
              body: JSON.parse(settled) as object,
            }).catch((error: unknown) => {
              onRefused(error);
              throw error;
            }),
    placeholderData: (previous) => previous,
    networkMode: 'always',
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  const isCurrent = settled === typed && preview.isSuccess && !preview.isPlaceholderData;
  return { preview, isCurrent };
}

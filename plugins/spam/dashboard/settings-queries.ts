import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamSettingsInput } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { queryOf, spamRequest } from './api';
import { SPAM_QUERY_KEY } from './constants';
import { errorMessageIdOf } from './model/errors';

const settingsPathOf = (storeId: string): string => `/spam/settings${queryOf({ storeId })}`;

/** The store's protection level and daily summary. */
export function useSpamSettings(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...SPAM_QUERY_KEY, 'settings'], scope, () =>
      spamRequest<SpamSettingsInput>(settingsPathOf(scope?.storeId ?? '')),
    ),
  );
}

/** Saves the store's settings, only while the page's store is still the active one (a switch in another tab). */
export function useSaveSpamSettings(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SpamSettingsInput) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        spamRequest<SpamSettingsInput>(settingsPathOf(scope?.storeId ?? ''), 'PUT', input),
      ),
    onSuccess: () => {
      toast.success(i18n._('spam.settings-saved'));
    },
    onError: (error) => {
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: SPAM_QUERY_KEY }),
  });
}

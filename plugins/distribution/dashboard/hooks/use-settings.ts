import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignmentSettings, SavedAssignmentSettings } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { distributionRequest } from '../api';
import { DISTRIBUTION_QUERY_KEY, SETTINGS_PATH } from '../constants';
import { errorMessageIdOf } from '../model/errors';

/** The business's assignment settings; the defaults before the first save. */
export function useSettings(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...DISTRIBUTION_QUERY_KEY, 'settings'], scope, () =>
      distributionRequest<SavedAssignmentSettings>(SETTINGS_PATH),
    ),
  );
}

/**
 * Saves the settings read at `expectedUpdatedAt`, only while the page's store is still the active one (a switch in
 * another tab).
 */
export function useSaveSettings(scope: StoreScope | null, expectedUpdatedAt: string | null) {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AssignmentSettings) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        distributionRequest<SavedAssignmentSettings>(SETTINGS_PATH, 'PUT', { ...input, expectedUpdatedAt }),
      ),
    onSuccess: () => {
      toast.success(i18n._('distribution.saved'));
    },
    onError: (error) => {
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: DISTRIBUTION_QUERY_KEY }),
  });
}

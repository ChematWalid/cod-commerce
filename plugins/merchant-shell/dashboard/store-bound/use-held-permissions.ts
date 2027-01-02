import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { heldPermissionsOf } from '../model/held-permissions';
import { type StoreScope, storeQuery } from './store-query';

/** The query key prefix of the caller's permissions on a store; each store adds its id. */
export const HELD_PERMISSIONS_QUERY_KEY = ['shell', 'effective-permissions'] as const;

const EFFECTIVE_PERMISSIONS_QUERY = 'query ShellEffectivePermissions { effectivePermissions { permissions } }';

const usePermissionsQuery = (scope: StoreScope | null) =>
  useQuery(
    storeQuery(HELD_PERMISSIONS_QUERY_KEY, scope, () =>
      api.query<{ readonly effectivePermissions: { readonly permissions: readonly string[] } }>(
        EFFECTIVE_PERMISSIONS_QUERY,
      ),
    ),
  );

export const useHeldPermissions = (scope: StoreScope | null): ReadonlySet<string> =>
  heldPermissionsOf(usePermissionsQuery(scope));

/** The caller's permissions with how their read went: no `data` until this store's are known. */
export function useHeldPermissionsAnswer(scope: StoreScope | null) {
  const answer = usePermissionsQuery(scope);
  const { data, isPlaceholderData, error, isError, refetch } = answer;
  const isKnown = data !== undefined && !isPlaceholderData;
  return { data: isKnown ? heldPermissionsOf(answer) : undefined, error, isError, refetch };
}

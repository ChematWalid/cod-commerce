import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import { heldPermissionsOf } from '../model/held-permissions';
import { type StoreScope, storeQuery } from './store-query';

/** The query key prefix of the caller's permissions on a store; each store adds its id. */
export const HELD_PERMISSIONS_QUERY_KEY = ['shell', 'effective-permissions'] as const;

const EFFECTIVE_PERMISSIONS_QUERY = 'query ShellEffectivePermissions { effectivePermissions { permissions } }';

export function useHeldPermissions(scope: StoreScope | null): ReadonlySet<string> {
  const answer = useQuery(
    storeQuery(HELD_PERMISSIONS_QUERY_KEY, scope, () =>
      api.query<{ readonly effectivePermissions: { readonly permissions: readonly string[] } }>(
        EFFECTIVE_PERMISSIONS_QUERY,
      ),
    ),
  );
  return heldPermissionsOf(answer);
}

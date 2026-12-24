import { useQuery } from '@tanstack/react-query';
import { api } from '@vendure/dashboard';
import type { MemberOption } from '../model/assignee-choices';
import { type StoreScope, storeQuery } from './store-query';
import { useHeldPermissions } from './use-held-permissions';

const MEMBERS_QUERY = `query ShellFilterMembers { teamMembers { items { administratorId name email } } }`;

/**
 * The team for an assignee filter, read only with `team.members.view`; without it `data` stays `undefined` and the
 * filter offers Me and Unassigned alone. shortcut: first page of members only, a team beyond one page needs a search
 * box.
 */
export function useAssignableMembers(scope: StoreScope | null) {
  const held = useHeldPermissions(scope);
  return useQuery(
    storeQuery(
      ['shell', 'filter-members'],
      held.has('team.members.view') ? scope : null,
      async (): Promise<readonly MemberOption[]> =>
        (await api.query<{ readonly teamMembers: { readonly items: readonly MemberOption[] } }>(MEMBERS_QUERY))
          .teamMembers.items,
    ),
  );
}

import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_ROUTES, type CarrierAccountDetails, type CarrierCatalogueView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, toast } from '@vendure/dashboard';
import { carriersRequest } from './api';
import { CARRIERS_QUERY_KEY, PRICES_POLL_MS } from './constants';
import { errorMessageIdOf, errorValuesOf } from './model/errors';

/** The business's connected accounts, oldest first; read again while one waits for its prices. */
export function useCarrierAccounts(scope: StoreScope | null) {
  return useQuery({
    ...storeQuery([...CARRIERS_QUERY_KEY, 'accounts'], scope, () =>
      carriersRequest<readonly CarrierAccountDetails[]>(CARRIER_ROUTES.accounts),
    ),
    refetchInterval: ({ state }) =>
      state.data?.some((account) => account.priceSync?.pending === true) === true ? PRICES_POLL_MS : false,
  });
}

/** Every carrier family and system, with the connect form of each available one. */
export function useCarrierCatalogue(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...CARRIERS_QUERY_KEY, 'catalogue'], scope, () =>
      carriersRequest<CarrierCatalogueView>(CARRIER_ROUTES.catalogue),
    ),
  );
}

/** A team member a courier account can be assigned to. */
export interface MemberOption {
  readonly administratorId: string;
  readonly name: string | null;
  readonly email: string;
}

const MEMBERS_QUERY = `query CarriersMembers($input: TeamMembersInput) {
  teamMembers(input: $input) { items { administratorId name email } total }
}`;

interface MembersAnswer {
  readonly teamMembers: {
    readonly items: readonly (Omit<MemberOption, 'administratorId'> & { readonly administratorId: string | null })[];
    readonly total: number;
  };
}

async function readActiveMembers(): Promise<readonly MemberOption[]> {
  const read: MemberOption[] = [];
  for (let page = 1, seen = 0; ; page += 1) {
    const { teamMembers } = await api.query<MembersAnswer>(MEMBERS_QUERY, { input: { tab: 'active', page } });
    for (const { administratorId, name, email } of teamMembers.items) {
      if (administratorId !== null) read.push({ administratorId, name, email });
    }
    seen += teamMembers.items.length;
    if (teamMembers.items.length === 0 || seen >= teamMembers.total) return read;
  }
}

/** The active members (`team.members.view`), every page. */
export function useActiveMembers(scope: StoreScope | null) {
  return useQuery(storeQuery([...CARRIERS_QUERY_KEY, 'members'], scope, readActiveMembers));
}

/** A sentence of the message catalogue. */
export interface DoneMessage {
  readonly id: string;
  readonly values?: Readonly<Record<string, string>>;
}

/** One write of the carriers API, and the sentence its success is told with, which may depend on the answer. */
export interface CarrierWrite {
  readonly path: string;
  readonly method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  readonly body?: unknown;
  readonly done: DoneMessage | ((answer: unknown) => DoneMessage);
}

/**
 * Runs a write for the tab's store, only while it is still the active one. Every carriers read refetches after it. A
 * success shows as a toast; a refusal does too, unless the caller shows it itself (`silent`).
 */
export function useCarrierWrite(
  scope: StoreScope | null,
  { silent = false, onSettled }: { readonly silent?: boolean; readonly onSettled?: () => void } = {},
) {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, body }: CarrierWrite) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () => carriersRequest<unknown>(path, method, body)),
    onSuccess: (answer, { done }) => {
      const { id, values } = typeof done === 'function' ? done(answer) : done;
      toast.success(i18n._(id, values));
    },
    onError: (error) => {
      if (!silent) toast.error(i18n._(errorMessageIdOf(error), errorValuesOf(error)));
    },
    onSettled: () => {
      onSettled?.();
      return client.invalidateQueries({ queryKey: CARRIERS_QUERY_KEY });
    },
  });
}

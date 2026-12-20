import { type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { type AssignmentRuleView, type AssignmentSummary, DISTRIBUTION_ROUTES } from '@cod/shared';
import { useQuery } from '@tanstack/react-query';
import { ordersRequest } from '../api';
import { ASSIGN_MEMBERS_QUERY_KEY, ASSIGN_RULES_QUERY_KEY } from '../constants';

const CLIENT_ERROR_FROM = 400;
const CLIENT_ERROR_BELOW = 500;
const RETRIES = 1;

/** A refusal (403: no `team.members.view`) is an answer the picker words; only a fault is tried again. */
const retryFault = (count: number, error: unknown): boolean => {
  const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 0;
  return count < RETRIES && !(status >= CLIENT_ERROR_FROM && status < CLIENT_ERROR_BELOW);
};

/**
 * The team and each member's state and load, from the distribution summary (D4408): the one member source of the
 * assign picker. Needs `team.members.view` and `orders.view-all`, so a 403 is expected for some callers.
 */
export function useAssignMembers(scope: StoreScope | null) {
  return useQuery({
    ...storeQuery(ASSIGN_MEMBERS_QUERY_KEY, scope, () => ordersRequest<AssignmentSummary>(DISTRIBUTION_ROUTES.summary)),
    retry: retryFault,
  });
}

/** The name of the exception rule that handed an order over, or `undefined` while unknown or when it is gone. */
export function useAssignRuleName(scope: StoreScope | null, ruleId: string | null): string | undefined {
  const rules = useQuery({
    ...storeQuery(ASSIGN_RULES_QUERY_KEY, scope, () => ordersRequest<AssignmentRuleView[]>(DISTRIBUTION_ROUTES.rules)),
    enabled: ruleId !== null,
    retry: false,
  });
  return rules.data?.find((rule) => rule.id === ruleId)?.name;
}

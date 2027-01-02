import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { SavedSpamRule, SpamRuleBacktestView, SpamRuleDraft, SpamRuleSchemaView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { queryOf, spamRequest } from './api';
import { SPAM_QUERY_KEY } from './constants';
import { errorMessageIdOf, SpamApiError } from './model/errors';

const RULES_PATH = '/spam/rules';

/** The fields, ops, value types, limits and ready-made rules the builder renders from (D4601). */
export function useRuleSchema(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...SPAM_QUERY_KEY, 'rule-schema'], scope, () =>
      spamRequest<SpamRuleSchemaView>(`${RULES_PATH}/schema`),
    ),
  );
}

/** The store's rules in evaluation order. */
export function useSpamRules(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...SPAM_QUERY_KEY, 'rules'], scope, () =>
      spamRequest<SavedSpamRule[]>(`${RULES_PATH}${queryOf({ storeId: scope?.storeId })}`),
    ),
  );
}

/** How a draft would have judged the store's recent orders (D4606); saves nothing, so nothing is refetched. */
export function useRuleBacktest(scope: StoreScope | null) {
  return useMutation({
    mutationFn: (draft: SpamRuleDraft) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        spamRequest<SpamRuleBacktestView>(
          `${RULES_PATH}/backtest${queryOf({ storeId: scope?.storeId })}`,
          'POST',
          draft,
        ),
      ),
  });
}

/** One write of the rules API: `suffix` is what follows `/spam/rules` (`''`, `/order` or `/<id>`). */
export interface RuleWrite {
  readonly suffix: string;
  readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
}

/**
 * Runs rule writes for the page's store, only while it is still the active one. Every spam read refetches after one.
 * A refusal shows as a toast, except a 400 when `handlesInvalid` is set: the builder shows those next to the field.
 */
export function useRuleWrite<Answer = unknown>(scope: StoreScope | null, handlesInvalid = false) {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ suffix, method, body }: RuleWrite) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        spamRequest<Answer>(`${RULES_PATH}${suffix}${queryOf({ storeId: scope?.storeId })}`, method, body),
      ),
    onError: (error) => {
      if (handlesInvalid && error instanceof SpamApiError && error.status === 400) return;
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: SPAM_QUERY_KEY }),
  });
}

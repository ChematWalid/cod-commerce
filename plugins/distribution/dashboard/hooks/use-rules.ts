import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import type { AssignmentRuleDraft, AssignmentRuleView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { distributionRequest } from '../api';
import { DISTRIBUTION_QUERY_KEY, RULES_PATH, RULES_REORDER_PATH } from '../constants';
import { errorMessageIdOf } from '../model/errors';
import { draftWithEnabled } from '../model/rule-form';
import { isolateName } from '../model/rule-sentence';

/** The rules, first tried first. */
export function useRules(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...DISTRIBUTION_QUERY_KEY, 'rules'], scope, () =>
      distributionRequest<AssignmentRuleView[]>(RULES_PATH),
    ),
  );
}

/** One write of the rules API. */
interface RuleWrite {
  readonly path: string;
  readonly method: 'POST' | 'PUT' | 'DELETE';
  readonly body?: unknown;
}

/**
 * Runs rule writes for the page's store, only while it is still the active one. Every distribution read refetches
 * after one, so a refused write leaves the list as the server holds it; the refusal shows as a toast.
 */
function useRuleWrite(scope: StoreScope | null) {
  const { i18n } = useLingui();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, body }: RuleWrite) =>
      sendForStore(scope?.channelToken ?? null, readRequestToken, () =>
        distributionRequest<unknown>(path, method, body),
      ),
    onError: (error) => {
      toast.error(i18n._(errorMessageIdOf(error)));
    },
    onSettled: () => client.invalidateQueries({ queryKey: DISTRIBUTION_QUERY_KEY }),
  });
}

const rulePath = (rule: AssignmentRuleView): string => `${RULES_PATH}/${encodeURIComponent(rule.id)}`;

/** The ids once the rule at `index` moves `by` places; `null` at either end of the list. */
function movedIds(ids: readonly string[], index: number, by: -1 | 1): readonly string[] | null {
  const moving = ids[index];
  const displaced = ids[index + by];
  if (moving === undefined || displaced === undefined) return null;
  return ids.map((id, at) => (at === index ? displaced : at === index + by ? moving : id));
}

type Write = ReturnType<typeof useRuleWrite>;

const toggleOf =
  (write: Write) =>
  (rule: AssignmentRuleView): void => {
    write.mutate({ path: rulePath(rule), method: 'PUT', body: draftWithEnabled(rule, !rule.enabled) });
  };

const removeOf =
  (write: Write, onDone: (message: string) => void) =>
  (rule: AssignmentRuleView, onSettled: () => void): void => {
    write.mutate(
      { path: rulePath(rule), method: 'DELETE' },
      {
        onSuccess: () => {
          onDone('distribution.rule-deleted');
        },
        onSettled,
      },
    );
  };

const saveOf =
  (write: Write, onDone: (message: string) => void) =>
  (rule: AssignmentRuleView | null, draft: AssignmentRuleDraft, onSaved: () => void): void => {
    const request: RuleWrite =
      rule === null
        ? { path: RULES_PATH, method: 'POST', body: draft }
        : { path: rulePath(rule), method: 'PUT', body: draft };
    write.mutate(request, {
      onSuccess: () => {
        onDone('distribution.rule-saved');
        onSaved();
      },
    });
  };

/**
 * The writes of the rules list. After a move the sentence a screen reader hears is kept as `announcement`; a
 * dialog's save runs through `save` (create when `rule` is null, else replace).
 */
export function useRuleActions(scope: StoreScope | null, rules: readonly AssignmentRuleView[]) {
  const { i18n } = useLingui();
  const write = useRuleWrite(scope);
  const [announcement, setAnnouncement] = useState('');
  const toastDone = (id: string): void => {
    toast.success(i18n._(id));
  };
  return {
    announcement,
    busy: write.isPending,
    toggle: toggleOf(write),
    remove: removeOf(write, toastDone),
    save: saveOf(write, toastDone),
    move: (rule: AssignmentRuleView, by: -1 | 1): void => {
      const index = rules.findIndex(({ id }) => id === rule.id);
      const ids = movedIds(
        rules.map(({ id }) => id),
        index,
        by,
      );
      if (ids === null) return;
      const moved = { name: isolateName(rule.name), position: index + by + 1, count: rules.length };
      write.mutate(
        { path: RULES_REORDER_PATH, method: 'PUT', body: { ids } },
        {
          onSuccess: () => {
            setAnnouncement(i18n._('distribution.rule-moved', moved));
          },
        },
      );
    },
  };
}

import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { draftOfView } from '../model/rule-draft';
import { movedIds } from '../model/rule-list';
import { type RuleWrite, useRuleWrite } from '../rule-queries';

const suffixOf = (rule: SpamRuleView): string => `/${encodeURIComponent(rule.id)}`;

const toggleWrite = (rule: SpamRuleView): RuleWrite => ({
  suffix: suffixOf(rule),
  method: 'PUT',
  body: draftOfView(rule, !rule.enabled),
});

/** The reorder write for moving `rule` one place, and the place it lands on; `null` at either end of the list. */
function moveWrite(rules: readonly SpamRuleView[], rule: SpamRuleView, by: -1 | 1) {
  const index = rules.findIndex(({ id }) => id === rule.id);
  const ids = movedIds(
    rules.map(({ id }) => id),
    index,
    by,
  );
  if (ids === null) return null;
  return { write: { suffix: '/order', method: 'PUT', body: { ids } } satisfies RuleWrite, position: index + by + 1 };
}

/**
 * The writes of the rules list: switch, move one place, delete. After a move the sentence a screen reader hears is
 * kept as `announcement`; a refusal shows as a toast (`useRuleWrite`).
 */
export function useRuleActions(scope: StoreScope, rules: readonly SpamRuleView[]) {
  const { i18n } = useLingui();
  const write = useRuleWrite(scope);
  const [announcement, setAnnouncement] = useState('');
  return {
    announcement,
    busy: write.isPending,
    toggle: (rule: SpamRuleView): void => {
      write.mutate(toggleWrite(rule));
    },
    move: (rule: SpamRuleView, by: -1 | 1): void => {
      const move = moveWrite(rules, rule, by);
      if (move === null) return;
      const name = `⁨${rule.name}⁩`;
      write.mutate(move.write, {
        onSuccess: () => {
          setAnnouncement(i18n._('spam.rule.moved', { name, position: move.position, count: rules.length }));
        },
      });
    },
    remove: (rule: SpamRuleView, onSettled: () => void): void => {
      write.mutate(
        { suffix: suffixOf(rule), method: 'DELETE' },
        {
          onSuccess: () => {
            toast.success(i18n._('spam.rule.deleted'));
          },
          onSettled,
        },
      );
    },
  };
}

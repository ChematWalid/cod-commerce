import { useSettledActiveChannel, useSwitchableStores } from '@cod/plugin-merchant-shell/shell-api';
import { type AssignmentSummaryMember, isolateLtr, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { SentenceWords } from '../model/rule-sentence';
import { SOURCE_MESSAGE_IDS } from '../model/state-labels';
import { wilayaNameOf } from '../model/wilaya-options';

/** How many targets the list names before "+N". */
const TARGETS_SHOWN = 2;

/** What the rule list needs to word a rule: its conditions as a sentence's values, and who it goes to. */
export interface RuleWords extends SentenceWords {
  /** "Amina, Yacine +2", or "Unknown member" for ids the team list does not hold. */
  readonly targetsOf: (targetIds: readonly string[], members: readonly AssignmentSummaryMember[] | undefined) => string;
}

/** The words of the rule list in the shown language, with the store names of the caller's stores. */
export function useRuleWords(): RuleWords {
  const { i18n } = useLingui();
  const { activeChannelId } = useSettledActiveChannel();
  const stores = useSwitchableStores(activeChannelId).data?.stores ?? [];
  const list = new Intl.ListFormat(i18n.locale, { type: 'disjunction' });
  const amount = new Intl.NumberFormat(i18n.locale);
  const sourceId = (value: string): string | undefined =>
    value in SOURCE_MESSAGE_IDS ? SOURCE_MESSAGE_IDS[value as keyof typeof SOURCE_MESSAGE_IDS] : undefined;
  return {
    translate: (id, values) => i18n._(id, values),
    list: (items) => list.format(items),
    valueOf: (kind, value) => {
      if (kind === 'total') return isolateLtr(amount.format(Number(value)));
      if (kind === 'wilayas') return isolateName(wilayaNameOf(value, i18n.locale));
      if (kind === 'sources') return i18n._(sourceId(value) ?? 'distribution.unknown-source');
      const store = stores.find(({ id }) => id === value);
      return store === undefined ? i18n._('distribution.unknown-store') : isolateName(store.name);
    },
    targetsOf: (targetIds, members) => {
      const names = targetIds.map((id) => {
        const name = members?.find(({ administratorId }) => administratorId === id)?.name;
        return name === null || name === undefined ? i18n._('distribution.unknown-member') : isolateName(name);
      });
      const rest = names.length - TARGETS_SHOWN;
      const shown = new Intl.ListFormat(i18n.locale, { type: 'unit', style: 'short' }).format(
        names.slice(0, TARGETS_SHOWN),
      );
      return rest > 0 ? `${shown} ${isolateLtr(`+${String(rest)}`)}` : shown;
    },
  };
}

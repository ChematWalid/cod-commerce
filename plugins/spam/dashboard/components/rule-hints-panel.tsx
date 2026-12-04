import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleBacktestView, SpamRuleDraft } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RULE_HINTS_SLOT_ID, RULE_HINTS_TEST_ID } from '../constants';
import { useRuleBacktest } from '../rule-queries';
import { checkErrorMessageIdOf, hintMessageIdOf, hintValuesOf, percentOf, resultMessageOf } from '../model/rule-hints';

/** The counts of the result and each hint under them. */
function Result({ view }: { readonly view: SpamRuleBacktestView }): ReactNode {
  const { i18n } = useLingui();
  const result = resultMessageOf(view);
  return (
    <div className="grid gap-2 text-sm" data-testid={RULE_HINTS_TEST_ID}>
      <p>{i18n._(result.id, result.values)}</p>
      {view.keptShare !== null && view.decided !== null && (
        <p className="text-muted-foreground">
          {i18n._('spam.rule.hints-kept', { decided: view.decided, percent: percentOf(view.keptShare) })}
        </p>
      )}
      {view.hints.length > 0 && (
        <ul className="grid gap-1">
          {view.hints.map((hint) => (
            <li key={hint.code} className="font-medium">
              {i18n._(hintMessageIdOf(hint.code), hintValuesOf(hint))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * "Check this rule" (D4606): replays the draft over the store's recent orders on request and shows the server's hints.
 * It sits in a form, so its button never submits; the answer is announced politely to screen readers.
 */
export function RuleHintsPanel(props: { readonly scope: StoreScope; readonly draft: SpamRuleDraft }): ReactNode {
  const { i18n } = useLingui();
  const check = useRuleBacktest(props.scope);
  return (
    <section id={RULE_HINTS_SLOT_ID} data-slot="rule-hints" className="grid gap-3">
      <h3 className="text-sm font-medium">{i18n._('spam.rule.hints-title')}</h3>
      <p className="text-muted-foreground text-xs">{i18n._('spam.rule.hints-scope')}</p>
      <div className="flex">
        <Button
          type="button"
          variant="outline"
          disabled={check.isPending}
          onClick={() => {
            check.mutate(props.draft);
          }}
        >
          {i18n._(check.isPending ? 'spam.rule.hints-checking' : 'spam.rule.hints-check')}
        </Button>
      </div>
      <div aria-live="polite" aria-busy={check.isPending}>
        {check.isError && (
          <p role="alert" className="text-destructive text-sm">
            {i18n._(checkErrorMessageIdOf(check.error))}
          </p>
        )}
        {check.isSuccess && <Result view={check.data} />}
      </div>
    </section>
  );
}

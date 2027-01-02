import {
  ConfirmDeleteDialog,
  type StoreScope,
  storePathFor,
  useHeldPermissions,
} from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleSchemaView, SavedSpamRule } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import {
  MANAGE_SPAM_KEY,
  NEW_RULE_PATH,
  RULES_LIST_TEST_ID,
  RULES_NEW_TEST_ID,
  TEMPLATE_SEARCH_PARAM,
} from '../constants';
import { useRuleActions } from '../hooks/use-rule-actions';
import { useRuleWords } from '../hooks/use-rule-words';
import { templateHintIdOf, templateNameIdOf, wordsOr } from '../model/rule-labels';
import { useRuleSchema, useSpamRules } from '../rule-queries';
import { LoadError, LoadingRows } from './list-states';
import { RuleLine } from './rule-line';

/** The ready-made rules the schema offers; each opens the builder filled in. Only shown to who may add rules. */
function Templates({ view, storeAlias }: { readonly view: SpamRuleSchemaView; readonly storeAlias: string }) {
  const { i18n } = useLingui();
  const words = useRuleWords();
  return (
    <section className="grid gap-2" aria-labelledby="spam-rule-templates-title">
      <h3 id="spam-rule-templates-title" className="text-sm font-medium">
        {i18n._('spam.rule.templates-title')}
      </h3>
      <ul className="grid gap-2 sm:grid-cols-2">
        {view.templates.map(({ id, rule }) => (
          <li key={id}>
            <Link
              to={storePathFor(NEW_RULE_PATH, storeAlias)}
              search={{ [TEMPLATE_SEARCH_PARAM]: id }}
              className="hover:bg-muted grid h-full gap-0.5 rounded-md border p-3"
            >
              <span className="text-sm font-medium">{wordsOr(words.translate, templateNameIdOf(id), rule.name)}</span>
              <span className="text-muted-foreground text-xs">
                {wordsOr(words.translate, templateHintIdOf(id), '')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface NewRuleButtonProps {
  readonly full: boolean;
  readonly max: number;
  readonly storeAlias: string;
}

/** "New rule", or why it is off: the store holds the schema's cap of rules. */
function NewRuleButton({ full, max, storeAlias }: NewRuleButtonProps): ReactNode {
  const { i18n } = useLingui();
  if (!full) {
    return (
      <div>
        <Button data-testid={RULES_NEW_TEST_ID} render={<Link to={storePathFor(NEW_RULE_PATH, storeAlias)} />}>
          {i18n._('spam.rule.new')}
        </Button>
      </div>
    );
  }
  return (
    <div className="grid justify-items-start gap-1">
      <Button type="button" disabled data-testid={RULES_NEW_TEST_ID} aria-describedby="spam-rules-cap">
        {i18n._('spam.rule.new')}
      </Button>
      <p id="spam-rules-cap" className="text-muted-foreground text-xs">
        {i18n._('spam.rule.cap', { max })}
      </p>
    </div>
  );
}

interface LoadedProps {
  readonly view: SpamRuleSchemaView;
  readonly rules: readonly SavedSpamRule[];
  readonly scope: StoreScope;
  readonly storeAlias: string;
}

interface RuleListProps extends LoadedProps {
  readonly actions: ReturnType<typeof useRuleActions>;
  readonly canManage: boolean;
  readonly onDelete: (rule: SavedSpamRule) => void;
}

/** The rules in order, or the sentence that there are none. */
function RuleList(props: RuleListProps): ReactNode {
  const { i18n } = useLingui();
  const words = useRuleWords();
  if (props.rules.length === 0) {
    return <p className="text-muted-foreground text-sm">{i18n._('spam.rule.empty')}</p>;
  }
  return (
    <ol data-testid={RULES_LIST_TEST_ID} className="grid gap-2">
      {props.rules.map((rule, index) => (
        <RuleLine
          key={rule.id}
          rule={rule}
          index={index}
          count={props.rules.length}
          schema={props.view.schema}
          words={words}
          storeAlias={props.storeAlias}
          canManage={props.canManage}
          busy={props.actions.busy}
          onToggle={props.actions.toggle}
          onMove={props.actions.move}
          onDelete={props.onDelete}
        />
      ))}
    </ol>
  );
}

/** Asks before a rule is deleted. */
function RemoveDialog(props: {
  readonly rule: SavedSpamRule | null;
  readonly actions: ReturnType<typeof useRuleActions>;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <ConfirmDeleteDialog
      item={props.rule}
      nameOf={(rule) => rule.name}
      messageIds={{
        title: 'spam.rule.delete-title',
        body: 'spam.rule.delete-body',
        cancel: 'spam.cancel',
        confirm: 'spam.rule.delete',
      }}
      pending={props.actions.busy}
      onConfirm={(rule) => {
        props.actions.remove(rule, props.onClose);
      }}
      onClose={props.onClose}
    />
  );
}

function LoadedRules(props: LoadedProps): ReactNode {
  const canManage = useHeldPermissions(props.scope).has(MANAGE_SPAM_KEY);
  const actions = useRuleActions(props.scope, props.rules);
  const [removing, setRemoving] = useState<SavedSpamRule | null>(null);
  const { maxRules } = props.view.limits;
  const full = props.rules.length >= maxRules;
  return (
    <div className="grid gap-4" aria-busy={actions.busy}>
      <p role="status" className="sr-only">
        {actions.announcement}
      </p>
      {canManage && <NewRuleButton full={full} max={maxRules} storeAlias={props.storeAlias} />}
      <RuleList {...props} actions={actions} canManage={canManage} onDelete={setRemoving} />
      {canManage && !full && <Templates view={props.view} storeAlias={props.storeAlias} />}
      <RemoveDialog
        rule={removing}
        actions={actions}
        onClose={() => {
          setRemoving(null);
        }}
      />
    </div>
  );
}

/**
 * The store's spam rules in evaluation order: switch, move up and down, delete, New rule and the ready-made rules,
 * with loading, empty and error states. The schema decides the cap.
 */
export function RulesBlock({ scope, storeAlias }: { readonly scope: StoreScope | null; readonly storeAlias: string }) {
  const schema = useRuleSchema(scope);
  const rules = useSpamRules(scope);
  if (schema.isError) return <LoadError error={schema.error} onRetry={() => void schema.refetch()} />;
  if (rules.isError) return <LoadError error={rules.error} onRetry={() => void rules.refetch()} />;
  if (scope === null || !schema.isSuccess || !rules.isSuccess) return <LoadingRows />;
  return <LoadedRules view={schema.data} rules={rules.data} scope={scope} storeAlias={storeAlias} />;
}

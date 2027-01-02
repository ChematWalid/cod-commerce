import { storePathFor } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleAction, SavedSpamRule } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Badge, Button, Switch } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RULE_ROW_TEST_ID, ruleEditorPathOf, SWITCH_TARGET } from '../constants';
import type { RuleWords } from '../hooks/use-rule-words';
import type { RuleSchema } from '../model/rule-draft';
import { clausesOf } from '../model/rule-summary';

const ACTION_BADGE_VARIANTS = {
  spam: 'destructive',
  flag: 'warning',
  accept: 'success',
} as const satisfies Record<SpamRuleAction, 'destructive' | 'warning' | 'success'>;

export interface RuleLineProps {
  readonly rule: SavedSpamRule;
  readonly index: number;
  readonly count: number;
  readonly schema: RuleSchema;
  readonly words: RuleWords;
  readonly storeAlias: string;
  readonly canManage: boolean;
  /** A write is in flight: the controls wait so two moves never cross. */
  readonly busy: boolean;
  readonly onToggle: (rule: SavedSpamRule) => void;
  readonly onMove: (rule: SavedSpamRule, by: -1 | 1) => void;
  readonly onDelete: (rule: SavedSpamRule) => void;
}

/** Its place, name (a link to the builder), action and on/off switch. */
function RuleHeader(props: RuleLineProps): ReactNode {
  const { i18n } = useLingui();
  const { rule } = props;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground text-sm tabular-nums">{props.index + 1}.</span>
      <Link
        to={storePathFor(ruleEditorPathOf(rule.id), props.storeAlias)}
        className="inline-flex min-h-6 items-center font-medium underline-offset-4 hover:underline"
      >
        <bdi className="[overflow-wrap:anywhere]">{rule.name}</bdi>
      </Link>
      <Badge variant={ACTION_BADGE_VARIANTS[rule.action]}>{props.words.label('action', rule.action)}</Badge>
      <Switch
        className={`ms-auto shrink-0 ${SWITCH_TARGET}`}
        checked={rule.enabled}
        disabled={!props.canManage || props.busy || rule.invalid === true}
        aria-label={i18n._('spam.rule.toggle', { name: rule.name })}
        onCheckedChange={() => {
          props.onToggle(rule);
        }}
      />
    </div>
  );
}

/** Move up and move down: buttons any keyboard can press, off at the ends of the list. */
function MoveButtons(props: RuleLineProps): ReactNode {
  const { i18n } = useLingui();
  const { rule } = props;
  const off = !props.canManage || props.busy;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={off || props.index === 0}
        aria-label={i18n._('spam.rule.move-up', { name: rule.name })}
        onClick={() => {
          props.onMove(rule, -1);
        }}
      >
        {i18n._('spam.rule.up')}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={off || props.index === props.count - 1}
        aria-label={i18n._('spam.rule.move-down', { name: rule.name })}
        onClick={() => {
          props.onMove(rule, 1);
        }}
      >
        {i18n._('spam.rule.down')}
      </Button>
    </>
  );
}

/** Move, edit (view when read-only) and delete. */
function RuleControls(props: RuleLineProps): ReactNode {
  const { i18n } = useLingui();
  const { rule } = props;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <MoveButtons {...props} />
      <Button
        size="sm"
        variant="outline"
        render={<Link to={storePathFor(ruleEditorPathOf(rule.id), props.storeAlias)} />}
      >
        {i18n._(props.canManage ? 'spam.rule.edit' : 'spam.rule.view')}
      </Button>
      {props.canManage && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ms-auto"
          disabled={props.busy}
          aria-label={i18n._('spam.rule.delete-named', { name: rule.name })}
          onClick={() => {
            props.onDelete(rule);
          }}
        >
          {i18n._('spam.rule.delete')}
        </Button>
      )}
    </div>
  );
}

/**
 * One rule in the list: its place, name, action, what it checks in plain words, and its controls. A rule the server
 * can no longer read says so instead, and stays off until deleted.
 */
export function RuleLine(props: RuleLineProps): ReactNode {
  const { i18n } = useLingui();
  const { words, rule } = props;
  const summary = words.joinClauses(clausesOf(rule.conditions, props.schema, words.summary));
  return (
    <li data-testid={RULE_ROW_TEST_ID} data-enabled={rule.enabled} className="grid gap-2 rounded-md border p-3">
      <RuleHeader {...props} />
      {rule.invalid === true ? (
        <p className="text-sm font-medium">{i18n._('spam.rule.unreadable')}</p>
      ) : (
        <p className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{summary}</p>
      )}
      <RuleControls {...props} />
    </li>
  );
}

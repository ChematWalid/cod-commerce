import { type SavedAssignmentRule, type AssignmentSummaryMember, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Switch,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RULE_ROW_TEST_ID, RULES_LIST_TEST_ID, SWITCH_TARGET } from '../constants';
import type { useRuleActions } from '../hooks/use-rules';
import { type RuleWords } from '../hooks/use-rule-words';
import { clausesOf } from '../model/rule-form';
import { sentenceOf } from '../model/rule-sentence';

type Actions = ReturnType<typeof useRuleActions>;

interface RuleListProps {
  readonly rules: readonly SavedAssignmentRule[];
  readonly members: readonly AssignmentSummaryMember[] | undefined;
  readonly words: RuleWords;
  readonly canEdit: boolean;
  readonly actions: Actions;
  readonly onEdit: (rule: SavedAssignmentRule) => void;
  readonly onDelete: (rule: SavedAssignmentRule) => void;
}

interface RowProps extends Omit<RuleListProps, 'rules'> {
  readonly rule: SavedAssignmentRule;
  readonly index: number;
  readonly count: number;
}

function MoreTrigger({ rule, busy }: { readonly rule: SavedAssignmentRule; readonly busy: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenuTrigger
      render={
        <Button
          size="icon"
          variant="ghost"
          aria-label={i18n._('distribution.rule-more', { name: isolateName(rule.name) })}
          disabled={busy}
        />
      }
    >
      ⋮
    </DropdownMenuTrigger>
  );
}

function MoreMenu({ rule, index, count, actions, onDelete }: RowProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenu>
      <MoreTrigger rule={rule} busy={actions.busy} />
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          disabled={index === 0}
          onClick={() => {
            actions.move(rule, -1);
          }}
        >
          {i18n._('distribution.rule-move-up')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={index === count - 1}
          onClick={() => {
            actions.move(rule, 1);
          }}
        >
          {i18n._('distribution.rule-move-down')}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onClick={() => {
            onDelete(rule);
          }}
        >
          {i18n._('distribution.rule-delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Edit, and a menu for the rarer moves: up, down, delete. Move is a button any keyboard can press. */
function RowActions(props: RowProps): ReactNode {
  const { i18n } = useLingui();
  const { rule } = props;
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={i18n._('distribution.rule-edit-named', { name: isolateName(rule.name) })}
        onClick={() => {
          props.onEdit(rule);
        }}
      >
        {i18n._('distribution.rule-edit')}
      </Button>
      <MoreMenu {...props} />
    </div>
  );
}

const CELL = 'md:table-cell md:px-3 md:py-3 md:align-top';

function RuleName({ rule, words }: Pick<RowProps, 'rule' | 'words'>): ReactNode {
  return (
    <th role="rowheader" scope="row" className={`col-start-2 row-start-1 text-start font-medium ${CELL}`}>
      <bdi className="[overflow-wrap:anywhere]">{rule.name}</bdi>
      <span className="text-muted-foreground mt-0.5 block text-sm font-normal [overflow-wrap:anywhere]">
        {sentenceOf(clausesOf(rule), words)}
      </span>
    </th>
  );
}

/** One rule: place, name with its sentence, who it goes to, the switch and the actions (a card on phones). */
function RuleRow(props: RowProps): ReactNode {
  const { i18n } = useLingui();
  const { rule } = props;
  return (
    <tr
      role="row"
      data-testid={RULE_ROW_TEST_ID}
      data-enabled={rule.enabled}
      className="mb-2 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 rounded-md border p-3 md:mb-0 md:table-row md:rounded-none md:border-0 md:border-b md:p-0"
    >
      <td
        role="cell"
        className="text-muted-foreground col-start-1 row-start-1 tabular-nums md:table-cell md:px-3 md:py-3 md:align-top"
      >
        {props.index + 1}
      </td>
      <RuleName rule={rule} words={props.words} />
      <td role="cell" className={`col-span-3 row-start-2 text-sm [overflow-wrap:anywhere] ${CELL}`}>
        <span className="text-muted-foreground md:sr-only">{i18n._('distribution.col-goes-to')}: </span>
        {props.words.targetsOf(rule.targetIds, props.members)}
      </td>
      <td role="cell" className={`col-start-3 row-start-1 ${CELL}`}>
        <Switch
          className={`shrink-0 ${SWITCH_TARGET}`}
          checked={rule.enabled}
          disabled={!props.canEdit || props.actions.busy}
          aria-label={i18n._('distribution.rule-toggle', { name: isolateName(rule.name) })}
          onCheckedChange={() => {
            props.actions.toggle(rule);
          }}
        />
      </td>
      <td role="cell" className={`col-span-3 row-start-3 ${CELL}`}>
        {props.canEdit && <RowActions {...props} />}
      </td>
    </tr>
  );
}

const COLUMN_MESSAGE_IDS = [
  'distribution.col-position',
  'distribution.col-rule',
  'distribution.col-goes-to',
  'distribution.col-enabled',
  'distribution.col-actions',
] as const;

function ListHead(): ReactNode {
  const { i18n } = useLingui();
  return (
    <thead role="rowgroup" className="sr-only md:not-sr-only md:table-header-group">
      <tr role="row" className="md:border-b">
        {COLUMN_MESSAGE_IDS.map((id) => (
          <th key={id} role="columnheader" scope="col" className="px-3 py-2 text-start font-medium">
            {i18n._(id)}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/**
 * The exceptions in the order they are tried, as a table on wide screens and one card per rule on phones. The page
 * writes a move at once; the order is meaning, so every move is a button and none needs a drag.
 */
export function RuleList({ rules, ...rest }: RuleListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <table role="table" data-testid={RULES_LIST_TEST_ID} className="block w-full text-sm md:table">
      <caption className="sr-only">{i18n._('distribution.rules-caption')}</caption>
      <ListHead />
      <tbody role="rowgroup" className="block md:table-row-group">
        {rules.map((rule, index) => (
          <RuleRow key={rule.id} rule={rule} index={index} count={rules.length} {...rest} />
        ))}
      </tbody>
    </table>
  );
}

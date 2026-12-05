import type { SpamRuleField } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { RULE_CONDITION_TEST_ID } from '../constants';
import type { RuleWords } from '../hooks/use-rule-words';
import { type ConditionForm, descriptorOf, fieldsInGroup, type RuleSchema } from '../model/rule-draft';
import { issueMessageIdOf, issueValuesOf, type RuleIssue } from '../model/rule-issues';
import { labelIdOf, wordsOr } from '../model/rule-labels';
import { RuleValueEditor } from './rule-value-editor';

export interface ConditionRowProps {
  readonly condition: ConditionForm;
  readonly index: number;
  readonly schema: RuleSchema;
  readonly field: SpamRuleField | undefined;
  readonly maxListValues: number;
  readonly words: RuleWords;
  readonly disabled: boolean;
  readonly issues: readonly RuleIssue[];
  readonly onField: (field: SpamRuleField) => void;
  readonly onOp: (op: string) => void;
  readonly onValue: (value: unknown) => void;
  readonly onRemove: () => void;
}

/** The field select, grouped as the schema groups them; a field not yet evaluable is listed but cannot be picked. */
function FieldSelect(props: ConditionRowProps): ReactNode {
  const { i18n } = useLingui();
  const { words, condition } = props;
  const known = props.field !== undefined;
  return (
    <Select
      value={condition.field}
      disabled={props.disabled}
      onValueChange={(id) => {
        const next = props.schema.fields.find((field) => field.id === id);
        if (next !== undefined && next.id !== condition.field) props.onField(next);
      }}
    >
      <SelectTrigger className="w-full sm:w-56" aria-label={i18n._('spam.rule.condition-field')}>
        <SelectValue>{words.label('field', condition.field)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {props.schema.groups.map((group) => (
          <SelectGroup key={group}>
            <SelectLabel>{words.label('group', group)}</SelectLabel>
            {fieldsInGroup(props.schema, group).map((field) => (
              <SelectItem key={field.id} value={field.id} disabled={!field.available && field.id !== condition.field}>
                {words.label('field', field.id)}
                {field.available ? '' : ` (${i18n._('spam.rule.field-soon')})`}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
        {!known && <SelectItem value={condition.field}>{words.label('field', condition.field)}</SelectItem>}
      </SelectContent>
    </Select>
  );
}

function OpSelect(props: ConditionRowProps): ReactNode {
  const { i18n } = useLingui();
  const ops = (props.field?.ops ?? []).map(({ op }) => op);
  const offered = ops.includes(props.condition.op) ? ops : [...ops, props.condition.op];
  return (
    <Select
      value={props.condition.op}
      disabled={props.disabled}
      onValueChange={(op) => {
        if (op !== null && op !== props.condition.op) props.onOp(op);
      }}
    >
      <SelectTrigger className="min-w-0 flex-1 sm:w-48 sm:flex-none" aria-label={i18n._('spam.rule.condition-op')}>
        <SelectValue>{props.words.summary.op(props.condition.field, props.condition.op)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {offered.map((op) => (
          <SelectItem key={op} value={op}>
            {props.words.summary.op(props.condition.field, op)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Why the row cannot work yet, from the schema: its field is not evaluable, or its field is not known at all. */
function RowNotice({ field, fieldId, words }: Pick<ConditionRowProps, 'field' | 'words'> & { fieldId: string }) {
  const { i18n } = useLingui();
  if (field === undefined) return <p className="text-muted-foreground text-sm">{i18n._('spam.rule.field-unknown')}</p>;
  if (field.available) return null;
  const needs = wordsOr(words.translate, labelIdOf('needs', fieldId), field.needs ?? '');
  return <p className="text-muted-foreground text-sm">{i18n._('spam.rule.field-unavailable-hint', { needs })}</p>;
}

/** The refusals the server gave this row, translated. */
function RowIssues(props: Pick<ConditionRowProps, 'issues' | 'words'> & { readonly valueType?: string }): ReactNode {
  const { i18n } = useLingui();
  const { issues, words } = props;
  if (issues.length === 0) return null;
  return (
    <ul role="alert" className="text-destructive grid gap-1 text-sm">
      {issues.map((issue) => (
        <li key={`${issue.code}:${JSON.stringify(issue.params)}`}>
          {i18n._(issueMessageIdOf(issue.code, props.valueType), issueValuesOf(issue, words.translate))}
        </li>
      ))}
    </ul>
  );
}

function RemoveButton(props: { disabled: boolean; onRemove: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="ms-auto shrink-0"
      disabled={props.disabled}
      onClick={props.onRemove}
    >
      {i18n._('spam.rule.condition-remove')}
    </Button>
  );
}

/** One condition: field, op and the value input the schema asks for; removable. */
export function RuleConditionRow(props: ConditionRowProps): ReactNode {
  const { i18n } = useLingui();
  const { condition, words } = props;
  return (
    <li
      data-testid={RULE_CONDITION_TEST_ID}
      data-field={condition.field}
      aria-label={i18n._('spam.rule.condition-n', { n: props.index + 1 })}
      className="grid gap-3 rounded-md border p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <FieldSelect {...props} />
        {/* On a phone the op and Remove share a line; from `sm` all three sit in the outer row. */}
        <div className="flex w-full items-center gap-2 sm:contents">
          <OpSelect {...props} />
          <RemoveButton disabled={props.disabled} onRemove={props.onRemove} />
        </div>
      </div>
      <RuleValueEditor
        descriptor={descriptorOf(props.field, condition.op)}
        value={condition.value}
        fieldLabel={words.label('field', condition.field)}
        disabled={props.disabled}
        maxListValues={props.maxListValues}
        words={words}
        onChange={props.onValue}
      />
      <RowNotice field={props.field} fieldId={condition.field} words={words} />
      <RowIssues issues={props.issues} words={words} valueType={descriptorOf(props.field, condition.op)?.type} />
    </li>
  );
}

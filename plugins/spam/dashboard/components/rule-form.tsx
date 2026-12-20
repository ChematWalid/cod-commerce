import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleSchemaView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Input, Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { RULE_ADD_CONDITION_TEST_ID, RULE_NAME_TEST_ID, SWITCH_TARGET } from '../constants';
import type { RuleWords } from '../hooks/use-rule-words';
import {
  canAddCondition,
  draftOf,
  fieldOf,
  fieldsThatCannotHold,
  type RuleForm as RuleFormState,
  withAddedCondition,
  withField,
  withoutCondition,
  withOp,
  withValue,
} from '../model/rule-draft';
import { type GroupedIssues, issueMessageIdOf, issueValuesOf, type RuleIssue } from '../model/rule-issues';
import { RuleActionPicker } from './rule-action-picker';
import { RuleConditionRow } from './rule-condition-row';
import { RuleHintsPanel } from './rule-hints-panel';

export interface RuleFormProps {
  readonly view: SpamRuleSchemaView;
  readonly scope: StoreScope;
  readonly form: RuleFormState;
  readonly issues: GroupedIssues;
  readonly words: RuleWords;
  readonly disabled: boolean;
  readonly formId: string;
  readonly mintKey: () => string;
  readonly onChange: (form: RuleFormState) => void;
  readonly onSubmit: () => void;
}

/** Issues that belong to the rule or its name rather than to one row, as translated alerts. */
function IssueList(props: { readonly issues: readonly RuleIssue[]; readonly words: RuleWords; readonly id?: string }) {
  const { i18n } = useLingui();
  if (props.issues.length === 0) return null;
  return (
    <ul id={props.id} role="alert" className="text-destructive grid gap-1 text-sm">
      {props.issues.map((issue) => (
        <li key={`${issue.code}:${JSON.stringify(issue.params)}`}>
          {i18n._(issueMessageIdOf(issue.code), issueValuesOf(issue, props.words.translate))}
        </li>
      ))}
    </ul>
  );
}

function NameField(props: RuleFormProps): ReactNode {
  const { i18n } = useLingui();
  const nameId = useId();
  const errorId = useId();
  const invalid = props.issues.name.length > 0;
  return (
    <div className="grid gap-1">
      <Label htmlFor={nameId}>{i18n._('spam.rule.name-label')}</Label>
      <Input
        id={nameId}
        data-testid={RULE_NAME_TEST_ID}
        value={props.form.name}
        maxLength={props.view.limits.nameMax}
        disabled={props.disabled}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => {
          props.onChange({ ...props.form, name: event.target.value });
        }}
      />
      <IssueList id={errorId} issues={props.issues.name} words={props.words} />
    </div>
  );
}

function EnabledSwitch(props: RuleFormProps): ReactNode {
  const { i18n } = useLingui();
  const switchId = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="grid gap-0.5">
        <Label htmlFor={switchId}>{i18n._('spam.rule.enabled-label')}</Label>
        <p className="text-muted-foreground text-xs">{i18n._('spam.rule.enabled-hint')}</p>
      </div>
      <Switch
        id={switchId}
        className={`shrink-0 ${SWITCH_TARGET}`}
        checked={props.form.enabled}
        disabled={props.disabled}
        onCheckedChange={(enabled) => {
          props.onChange({ ...props.form, enabled });
        }}
      />
    </div>
  );
}

/** The rows, each changing only itself. */
function ConditionRows(props: RuleFormProps): ReactNode {
  const { form, view } = props;
  return (
    <ul className="grid gap-3">
      {form.conditions.map((condition, index) => (
        <RuleConditionRow
          key={condition.key}
          condition={condition}
          index={index}
          schema={view.schema}
          field={fieldOf(view.schema, condition.field)}
          maxListValues={view.limits.maxListValues}
          words={props.words}
          disabled={props.disabled}
          issues={props.issues.rows.get(index) ?? []}
          onField={(field) => {
            props.onChange(withField(form, condition.key, field));
          }}
          onOp={(op) => {
            props.onChange(withOp(form, condition.key, fieldOf(view.schema, condition.field), op));
          }}
          onValue={(value) => {
            props.onChange(withValue(form, condition.key, value));
          }}
          onRemove={() => {
            props.onChange(withoutCondition(form, condition.key));
          }}
        />
      ))}
    </ul>
  );
}

/** Adds a row, up to the schema's cap; at the cap it says why it is off. */
function AddConditionButton(props: RuleFormProps): ReactNode {
  const { i18n } = useLingui();
  const { maxConditions } = props.view.limits;
  const full = !canAddCondition(props.form, maxConditions);
  const capId = `${props.formId}-cap`;
  return (
    <div className="grid justify-items-start gap-1">
      <Button
        type="button"
        variant="outline"
        data-testid={RULE_ADD_CONDITION_TEST_ID}
        disabled={props.disabled || full}
        aria-describedby={full ? capId : undefined}
        onClick={() => {
          props.onChange(withAddedCondition(props.form, props.view.schema, props.mintKey));
        }}
      >
        {i18n._('spam.rule.condition-add')}
      </Button>
      {full && (
        <p id={capId} className="text-muted-foreground text-xs">
          {i18n._('spam.rule.conditions-cap', { max: maxConditions })}
        </p>
      )}
    </div>
  );
}

function ConditionsSection(props: RuleFormProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-3">
      <h3 className="text-sm font-medium">{i18n._('spam.rule.conditions-title')}</h3>
      <p className="text-muted-foreground text-xs">{i18n._('spam.rule.conditions-hint')}</p>
      {props.form.conditions.length === 0 && (
        <p className="text-muted-foreground text-sm">{i18n._('spam.rule.conditions-empty')}</p>
      )}
      <ConditionRows {...props} />
      <IssueList issues={props.issues.rule} words={props.words} />
      <AddConditionButton {...props} />
    </div>
  );
}

const countIssues = ({ name, rule, rows }: GroupedIssues): number =>
  name.length + rule.length + [...rows.values()].reduce((sum, row) => sum + row.length, 0);

/** The builder's fields: name and switch, the conditions from the schema, the action. Saving is the page's bar. */
export function RuleFormFields(props: RuleFormProps): ReactNode {
  const { i18n } = useLingui();
  const problems = countIssues(props.issues);
  return (
    <form
      id={props.formId}
      className="grid gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      {problems > 0 && (
        <p role="alert" className="text-destructive text-sm font-medium">
          {i18n._('spam.rule.fix-issues', { count: problems })}
        </p>
      )}
      <div className="grid gap-4">
        <NameField {...props} />
        <EnabledSwitch {...props} />
      </div>
      <ConditionsSection {...props} />
      <RuleActionPicker
        action={props.form.action}
        cannotHold={fieldsThatCannotHold(props.form, props.view.schema)}
        words={props.words}
        disabled={props.disabled}
        onChange={(action) => {
          props.onChange({ ...props.form, action });
        }}
      />
      {/* A new key drops a result that was made for an older draft. */}
      <RuleHintsPanel key={JSON.stringify(draftOf(props.form))} scope={props.scope} draft={draftOf(props.form)} />
    </form>
  );
}

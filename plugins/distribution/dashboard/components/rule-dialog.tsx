import { type AssignmentRuleDraft, type SavedAssignmentRule, DISTRIBUTION_LIMITS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Switch,
} from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { RULE_SAVE_TEST_ID, SWITCH_TARGET } from '../constants';
import {
  draftOfRuleForm,
  EMPTY_RULE_FORM,
  formOfRule,
  type RuleForm,
  type RuleFormErrors,
  ruleErrorsOf,
} from '../model/rule-form';
import { RuleConditions } from './rule-conditions';
import { RuleTargets, type TargetsMembers } from './rule-targets';

interface RuleDialogProps extends TargetsMembers {
  /** The rule to edit; `null` starts a new one. */
  readonly rule: SavedAssignmentRule | null;
  readonly busy: boolean;
  readonly onSave: (draft: AssignmentRuleDraft) => void;
  readonly onClose: () => void;
}

interface NameFieldsProps {
  readonly form: RuleForm;
  readonly error: string | undefined;
  readonly onChange: (change: Partial<RuleForm>) => void;
}

function NameField({ form, error, onChange }: NameFieldsProps): ReactNode {
  const { i18n } = useLingui();
  const nameId = useId();
  const errorId = `${nameId}-error`;
  return (
    <div className="grid gap-1">
      <Label htmlFor={nameId}>{i18n._('distribution.rule-name')}</Label>
      <Input
        id={nameId}
        required
        maxLength={DISTRIBUTION_LIMITS.ruleNameMax}
        value={form.name}
        aria-invalid={error !== undefined}
        aria-describedby={error === undefined ? undefined : errorId}
        onChange={(event) => {
          onChange({ name: event.target.value });
        }}
      />
      {error !== undefined && (
        <p id={errorId} className="text-destructive text-xs">
          {i18n._(error)}
        </p>
      )}
    </div>
  );
}

function EnabledField({ form, onChange }: Pick<NameFieldsProps, 'form' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const switchId = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={switchId}>{i18n._('distribution.rule-enabled')}</Label>
      <Switch
        id={switchId}
        className={`shrink-0 ${SWITCH_TARGET}`}
        checked={form.enabled}
        onCheckedChange={(enabled) => {
          onChange({ enabled });
        }}
      />
    </div>
  );
}

interface FormProps extends TargetsMembers {
  readonly form: RuleForm;
  readonly errors: RuleFormErrors;
  readonly busy: boolean;
  readonly onChange: (change: Partial<RuleForm>) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

function RuleFormBody(props: FormProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <div className="grid gap-3">
        <NameField form={props.form} error={props.errors.name} onChange={props.onChange} />
        <EnabledField form={props.form} onChange={props.onChange} />
      </div>
      <RuleConditions form={props.form} errors={props.errors} onChange={props.onChange} />
      <RuleTargets
        picked={props.form.targetIds}
        members={props.members}
        forbidden={props.forbidden}
        error={props.errors.targets}
        onChange={(targetIds) => {
          props.onChange({ targetIds });
        }}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onCancel}>
          {i18n._('distribution.cancel')}
        </Button>
        <Button type="submit" data-testid={RULE_SAVE_TEST_ID} disabled={props.busy} aria-busy={props.busy}>
          {i18n._('distribution.rule-save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Adds or edits an exception. Messages show once Save was tried, then follow the fields; the server checks the stores
 * and targets against the business and a refusal comes back as a toast.
 */
export function RuleDialog(props: RuleDialogProps): ReactNode {
  const { i18n } = useLingui();
  const [form, setForm] = useState<RuleForm>(props.rule === null ? EMPTY_RULE_FORM : formOfRule(props.rule));
  const [tried, setTried] = useState(false);
  const submit = (): void => {
    const draft = draftOfRuleForm(form);
    setTried(true);
    if (draft !== null) props.onSave(draft);
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {i18n._(props.rule === null ? 'distribution.rule-new-title' : 'distribution.rule-edit-title')}
          </DialogTitle>
          <DialogDescription>{i18n._('distribution.rule-dialog-hint')}</DialogDescription>
        </DialogHeader>
        <RuleFormBody
          form={form}
          errors={tried ? ruleErrorsOf(form) : {}}
          members={props.members}
          forbidden={props.forbidden}
          busy={props.busy}
          onChange={(next) => {
            setForm((current) => ({ ...current, ...next }));
          }}
          onSubmit={submit}
          onCancel={props.onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

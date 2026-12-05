import { SPAM_RULE_ACTIONS, type SpamRuleAction } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { RADIO_TARGET } from '../constants';
import type { RuleWords } from '../hooks/use-rule-words';
import { ACTION_HINT_IDS, labelIdOf } from '../model/rule-labels';

const isAction = (value: string): value is SpamRuleAction => (SPAM_RULE_ACTIONS as readonly string[]).includes(value);

interface ActionPickerProps {
  readonly action: SpamRuleAction;
  /** Ids of the fields in the rule that cannot hold an order; while there are any, To Spam is off the table. */
  readonly cannotHold: readonly string[];
  readonly words: RuleWords;
  readonly disabled: boolean;
  readonly onChange: (action: SpamRuleAction) => void;
}

/** One action: its name and what it does, with the reason it is off when the rule cannot use it. */
function ActionOption(props: {
  readonly id: string;
  readonly action: SpamRuleAction;
  readonly off: boolean;
  readonly why: string | null;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex items-start gap-2">
      <RadioGroupItem
        id={props.id}
        className={RADIO_TARGET}
        value={props.action}
        disabled={props.off}
        aria-describedby={`${props.id}-hint`}
      />
      <div className="grid gap-0.5 pt-0.5">
        <Label htmlFor={props.id}>{i18n._(labelIdOf('action', props.action))}</Label>
        <p id={`${props.id}-hint`} className="text-muted-foreground text-xs">
          {i18n._(ACTION_HINT_IDS[props.action])}
          {props.why === null ? '' : ` ${props.why}`}
        </p>
      </div>
    </div>
  );
}

/** What a matching rule does: To Spam, Flag as suspicious or Always accept, each with what it means. */
export function RuleActionPicker(props: ActionPickerProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  const blocked = props.cannotHold.length > 0;
  const fields = props.words.summary.list(props.cannotHold.map((id) => props.words.label('field', id)));
  const why = blocked ? i18n._('spam.rule.cannot-hold', { fields }) : null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{i18n._('spam.rule.action-legend')}</legend>
      <RadioGroup
        value={props.action}
        disabled={props.disabled}
        onValueChange={(next: string) => {
          if (isAction(next)) props.onChange(next);
        }}
      >
        {SPAM_RULE_ACTIONS.map((action) => (
          <ActionOption
            key={action}
            id={`${baseId}-${action}`}
            action={action}
            off={action === 'spam' && blocked && props.action !== 'spam'}
            why={action === 'spam' ? why : null}
          />
        ))}
      </RadioGroup>
      {blocked && props.action === 'spam' && (
        <p role="alert" className="text-destructive text-sm">
          {why}
        </p>
      )}
    </fieldset>
  );
}

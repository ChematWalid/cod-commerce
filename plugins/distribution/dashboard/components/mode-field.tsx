import { ASSIGNMENT_MODES, type AssignmentMode } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { MODE_TEST_ID, RADIO_TARGET } from '../constants';

/** Each mode's name and what it does, so the choice explains itself (D4405). */
const MODE_MESSAGE_IDS: Readonly<Record<AssignmentMode, { readonly label: string; readonly hint: string }>> = {
  evenly: { label: 'distribution.mode-evenly', hint: 'distribution.mode-evenly-hint' },
  'in-turn': { label: 'distribution.mode-in-turn', hint: 'distribution.mode-in-turn-hint' },
  nobody: { label: 'distribution.mode-nobody', hint: 'distribution.mode-nobody-hint' },
};

const isMode = (value: string): value is AssignmentMode => (ASSIGNMENT_MODES as readonly string[]).includes(value);

interface ModeFieldProps {
  readonly mode: AssignmentMode;
  readonly disabled: boolean;
  readonly onChange: (mode: AssignmentMode) => void;
}

/** How new orders are handed out: three radios, each with a one-line explanation. */
export function ModeField({ mode, disabled, onChange }: ModeFieldProps): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  return (
    <fieldset className="grid gap-2" data-testid={MODE_TEST_ID} disabled={disabled}>
      <legend className="sr-only">{i18n._('distribution.mode-legend')}</legend>
      <RadioGroup
        value={mode}
        disabled={disabled}
        onValueChange={(next: string) => {
          if (isMode(next)) onChange(next);
        }}
      >
        {ASSIGNMENT_MODES.map((value) => (
          <div key={value} className="flex items-start gap-2">
            <RadioGroupItem
              id={`${baseId}-${value}`}
              className={RADIO_TARGET}
              value={value}
              aria-describedby={`${baseId}-${value}-hint`}
            />
            <div className="grid gap-0.5 pt-0.5">
              <Label htmlFor={`${baseId}-${value}`}>{i18n._(MODE_MESSAGE_IDS[value].label)}</Label>
              <p id={`${baseId}-${value}-hint`} className="text-muted-foreground text-xs">
                {i18n._(MODE_MESSAGE_IDS[value].hint)}
              </p>
            </div>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

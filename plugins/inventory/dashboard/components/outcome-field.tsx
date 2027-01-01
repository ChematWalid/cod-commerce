import type { SettlementOutcome } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useId } from 'react';

const OUTCOME_IDS: Readonly<Record<SettlementOutcome, { readonly label: string; readonly hint: string }>> = {
  restock: { label: 'inventory.outcome-restock', hint: 'inventory.outcome-restock-hint' },
  damaged: { label: 'inventory.outcome-damaged', hint: 'inventory.outcome-damaged-hint' },
  'written-off': { label: 'inventory.outcome-written-off', hint: 'inventory.outcome-written-off-hint' },
};

interface OutcomeProps {
  readonly name: string;
  readonly outcome: SettlementOutcome;
  readonly isChosen: boolean;
  readonly onChoose: () => void;
}

function Outcome({ name, outcome, isChosen, onChoose }: OutcomeProps): ReactNode {
  const { i18n } = useLingui();
  const id = `${name}-${outcome}`;
  const ids = OUTCOME_IDS[outcome];
  return (
    <label className="border-input has-[:checked]:border-primary has-[:checked]:bg-accent has-[:focus-visible]:ring-ring/50 flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:focus-visible]:ring-[3px]">
      <input
        type="radio"
        name={name}
        className="accent-primary mt-1 size-4 shrink-0"
        aria-labelledby={id}
        aria-describedby={`${id}-hint`}
        checked={isChosen}
        onChange={onChoose}
      />
      <span className="grid gap-1 text-sm">
        <span id={id} className="font-medium">
          {i18n._(ids.label)}
        </span>
        <span id={`${id}-hint`} className="text-muted-foreground">
          {i18n._(ids.hint)}
        </span>
      </span>
    </label>
  );
}

interface OutcomeFieldProps {
  readonly outcomes: readonly SettlementOutcome[];
  readonly value: SettlementOutcome | null;
  readonly errorId: string | undefined;
  readonly onChange: (outcome: SettlementOutcome) => void;
}

export function OutcomeField({ outcomes, value, errorId, onChange }: OutcomeFieldProps): ReactNode {
  const { i18n } = useLingui();
  const name = useId();
  const messageId = `${name}-error`;
  return (
    <fieldset className="grid gap-2" aria-describedby={errorId === undefined ? undefined : messageId}>
      <legend className="mb-2 text-sm font-medium">{i18n._('inventory.outcome')}</legend>
      {outcomes.map((outcome) => (
        <Outcome
          key={outcome}
          {...{ name, outcome }}
          isChosen={value === outcome}
          onChoose={() => {
            onChange(outcome);
          }}
        />
      ))}
      {errorId !== undefined && (
        <p id={messageId} role="alert" className="text-destructive text-sm">
          {i18n._(errorId)}
        </p>
      )}
    </fieldset>
  );
}

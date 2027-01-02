import { Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

interface SwitchRowProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly locked?: boolean;
  readonly onChange: (checked: boolean) => void;
}

/** One on/off setting: its label and hint at the start, the switch at the end of the row. */
export function SwitchRow({
  label,
  hint,
  checked,
  disabled = false,
  locked = false,
  onChange,
}: SwitchRowProps): ReactNode {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex items-start justify-between gap-3 pe-3">
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint !== undefined && (
          <p id={hintId} className="text-muted-foreground text-xs">
            {hint}
          </p>
        )}
      </div>
      <Switch
        id={id}
        {...(hint !== undefined && { 'aria-describedby': hintId })}
        className="shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        aria-disabled={locked || undefined}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(on) => {
          if (!locked) onChange(on);
        }}
      />
    </div>
  );
}

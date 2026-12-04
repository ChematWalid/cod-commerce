import { useLingui } from '@lingui/react';
import { Button, Label, Switch } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

interface SwitchFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly testId?: string;
  readonly onChange: (checked: boolean) => void;
}

/** One on/off setting: its label and hint at the start, the switch at the end of a 44 px row. */
export function SwitchField({ label, hint, checked, disabled, testId, onChange }: SwitchFieldProps): ReactNode {
  const id = useId();
  const hintId = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        {hint !== undefined && (
          <p id={hintId} className="text-muted-foreground text-xs">
            {hint}
          </p>
        )}
      </div>
      <Switch
        id={id}
        data-testid={testId}
        aria-describedby={hint === undefined ? undefined : hintId}
        className="shrink-0"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(on) => {
          onChange(on);
        }}
      />
    </div>
  );
}

/** The server's refusal of a dialog's save, under its fields. */
export function DialogError({ messageId }: { readonly messageId: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (messageId === null) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {i18n._(messageId)}
    </p>
  );
}

/** A section's state while its read loads or failed: a sentence, and on failure an announced error with a retry. */
export function ReadState({ failed, onRetry }: { readonly failed: boolean; readonly onRetry: () => void }) {
  const { i18n } = useLingui();
  return failed ? (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-destructive text-sm">{i18n._('order-ops.error-load')}</p>
      <Button type="button" variant="outline" onClick={onRetry}>
        {i18n._('order-ops.retry')}
      </Button>
    </div>
  ) : (
    <p role="status" aria-busy className="text-muted-foreground text-sm">
      {i18n._('order-ops.loading')}
    </p>
  );
}

interface RowButtonProps {
  /** The visible word ("Edit"), and the label naming the row ("Edit {name}") that a screen reader hears. */
  readonly labelId: string;
  readonly namedLabelId: string;
  readonly name: string;
  readonly onClick: () => void;
}

/** A frequent row action kept on the row (issue 489), 44 px tall, its accessible name holding the row's name. */
export function RowButton({ labelId, namedLabelId, name, onClick }: RowButtonProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      className="min-h-11"
      aria-label={i18n._(namedLabelId, { name })}
      onClick={onClick}
    >
      {i18n._(labelId)}
    </Button>
  );
}

import { useLingui } from '@lingui/react';
import { Input, Label, PasswordInput } from '@vendure/dashboard';
import { type ComponentProps, type ReactNode, useId } from 'react';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id' | 'size'> {
  readonly label: string;
  readonly errorId?: string | undefined;
  readonly hint?: string;
  readonly isPassword?: boolean;
  /** Fixed text after the input, in a left-to-right row whatever the page direction. */
  readonly suffix?: string | undefined;
}

/** The stock stylesheet sets `direction` on every element of an RTL page, so the `dir` attribute alone does nothing. */
const LTR_RUN = { direction: 'ltr' } as const;

/** One labelled input with its hint and its translated error. */
export function TextField({ label, errorId, hint, isPassword = false, suffix, ...input }: TextFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const messageId = useId();
  const Control = isPassword ? PasswordInput : Input;
  const describedBy = [hint === undefined ? null : `${messageId}-hint`, errorId === undefined ? null : messageId];
  const control = (
    <Control
      {...input}
      id={id}
      aria-invalid={errorId === undefined ? undefined : true}
      aria-describedby={describedBy.filter(Boolean).join(' ') || undefined}
    />
  );
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {suffix === undefined ? (
        control
      ) : (
        <div dir="ltr" style={LTR_RUN} className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">{control}</div>
          <span style={LTR_RUN} className="text-muted-foreground shrink-0 text-sm">
            {suffix}
          </span>
        </div>
      )}
      {hint !== undefined && (
        <p id={`${messageId}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      {errorId !== undefined && (
        <p id={messageId} role="alert" className="text-destructive text-sm">
          {i18n._(errorId)}
        </p>
      )}
    </div>
  );
}

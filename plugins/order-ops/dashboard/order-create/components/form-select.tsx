import { useLingui } from '@lingui/react';
import { Label, NativeSelect, NativeSelectOption } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

export interface FormSelectOption {
  readonly value: string;
  readonly label: string;
}

interface FormSelectProps {
  readonly labelId: string;
  /** The first, empty choice ("Choose a wilaya"); none when a value is always chosen. */
  readonly emptyId?: string;
  readonly options: readonly FormSelectOption[];
  readonly value: string;
  readonly disabled?: boolean;
  /** The catalogue id of the refusal to show under the select, linked to it. */
  readonly errorId?: string | undefined;
  readonly hintId?: string | undefined;
  readonly onValue: (value: string) => void;
  readonly onBlur: () => void;
}

interface MessagesProps {
  readonly baseId: string;
  readonly hintId: string | undefined;
  readonly errorId: string | undefined;
}

/** The hint and the refusal under a field; their ids are what the control's `aria-describedby` points to. */
function Messages({ baseId, hintId, errorId }: MessagesProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {hintId !== undefined && (
        <p id={`${baseId}-hint`} className="text-muted-foreground text-xs">
          {i18n._(hintId)}
        </p>
      )}
      {errorId !== undefined && (
        <p id={baseId} role="alert" className="text-destructive text-sm">
          {i18n._(errorId)}
        </p>
      )}
    </>
  );
}

/** A native select (a phone shows its own picker) with its label, hint and refusal linked to it. */
export function FormSelect(props: FormSelectProps): ReactNode {
  const { labelId, emptyId, options, value, disabled = false, errorId, hintId, onValue, onBlur } = props;
  const { i18n } = useLingui();
  const selectId = useId();
  const baseId = useId();
  const described = [hintId === undefined ? '' : `${baseId}-hint`, errorId === undefined ? '' : baseId]
    .filter((id) => id !== '')
    .join(' ');
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={selectId}>{i18n._(labelId)}</Label>
      <NativeSelect
        id={selectId}
        className="min-h-11 w-full"
        value={value}
        disabled={disabled}
        aria-invalid={errorId === undefined ? undefined : true}
        aria-describedby={described === '' ? undefined : described}
        onChange={(event) => {
          onValue(event.target.value);
        }}
        onBlur={onBlur}
      >
        {emptyId !== undefined && <NativeSelectOption value="">{i18n._(emptyId)}</NativeSelectOption>}
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Messages baseId={baseId} hintId={hintId} errorId={errorId} />
    </div>
  );
}

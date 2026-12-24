import { ORDER_LIST_TEXT_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Checkbox, Input, Label } from '@vendure/dashboard';
import { type ComponentProps, type ReactNode, type RefObject, useId } from 'react';
import { NO_BURST, type Reading, readingOf } from '../model/scan-burst';

interface ScanInputProps {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly onRead: (reading: Reading) => void;
  readonly isSoundOn: boolean;
  readonly onSound: (isOn: boolean) => void;
}

/**
 * The one field a scanner types into: emptied the moment Enter arrives, so the next code starts clean. The key listener
 * takes the Enter of a keyboard; the form is for a submit that came without one.
 */
export function ScanInput({ input, onRead, isSoundOn, onSound }: ScanInputProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const submit: NonNullable<ComponentProps<'form'>['onSubmit']> = (event) => {
    event.preventDefault();
    const field = input.current;
    if (field === null) return;
    const reading = readingOf(NO_BURST, field.value);
    field.value = '';
    field.focus();
    if (reading !== undefined) onRead(reading);
  };
  return (
    <form onSubmit={submit} className="grid gap-2">
      <Label htmlFor={id}>{i18n._('returns.scan-input')}</Label>
      <Input
        ref={input}
        id={id}
        dir="ltr"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={ORDER_LIST_TEXT_MAX_LENGTH}
        className="min-h-11"
      />
      <Label className="flex min-h-11 items-center gap-2 justify-self-start">
        <Checkbox
          checked={isSoundOn}
          onCheckedChange={(checked: boolean) => {
            onSound(checked);
            input.current?.focus();
          }}
        />
        {i18n._('returns.scan-sound')}
      </Label>
    </form>
  );
}

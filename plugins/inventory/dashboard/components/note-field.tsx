import { STOCK_NOTE_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';

interface NoteFieldProps {
  readonly note: string;
  readonly onChange: (note: string) => void;
}

export function NoteField({ note, onChange }: NoteFieldProps): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._('inventory.note')}</Label>
      <Textarea
        id={id}
        maxLength={STOCK_NOTE_MAX}
        value={note}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </div>
  );
}

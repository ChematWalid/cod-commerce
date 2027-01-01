import { TextAreaField } from '@cod/plugin-merchant-shell/shell-api';
import { STOCK_NOTE_MAX } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';

interface NoteFieldProps {
  readonly note: string;
  readonly onChange: (note: string) => void;
}

export function NoteField({ note, onChange }: NoteFieldProps): ReactNode {
  const { i18n } = useLingui();
  return <TextAreaField label={i18n._('inventory.note')} maxLength={STOCK_NOTE_MAX} value={note} onChange={onChange} />;
}

import type { CollectionPreviewView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { CollectionPartProps } from './collection-reasons';
import { NoteField } from './money-fields';

interface CollectionNoteProps extends Pick<CollectionPartProps, 'form' | 'onChange'> {
  readonly preview: Pick<CollectionPreviewView, 'needsNote' | 'isAllowed'> | undefined;
}

const NO_NEEDS = { needsNote: false, isAllowed: true };

export function CollectionNote({ preview = NO_NEEDS, form, onChange }: CollectionNoteProps): ReactNode {
  const { i18n } = useLingui();
  const { needsNote, isAllowed } = preview;
  return (
    <div className="grid grid-cols-1 gap-2">
      <NoteField
        note={form.note}
        isNeeded={needsNote}
        onChange={(note) => {
          onChange({ note });
        }}
      />
      <p role="status" className={isAllowed ? 'text-sm' : 'text-destructive text-sm'}>
        {!isAllowed && i18n._('finance.code-write-off-not-allowed')}
        {isAllowed && needsNote && i18n._('finance.code-write-off-note-required')}
      </p>
    </div>
  );
}

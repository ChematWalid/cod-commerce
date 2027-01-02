import { ErrorText } from '@cod/plugin-merchant-shell/shell-api';
import type { CollectionPreviewView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { CollectionPartProps } from './collection-reasons';
import { NoteField } from './entry-fields';

interface WriteOffNeedsProps extends Pick<CollectionPartProps, 'form' | 'onChange'> {
  readonly preview: CollectionPreviewView | undefined;
}

export function WriteOffNeeds({ preview, form, onChange }: WriteOffNeedsProps): ReactNode {
  const { i18n } = useLingui();
  if (preview === undefined) return null;
  if (!preview.isAllowed) return <ErrorText>{i18n._('finance.code-write-off-not-allowed')}</ErrorText>;
  if (!preview.needsNote) return null;
  return (
    <div className="grid grid-cols-1 gap-2">
      <p role="status" className="text-sm">
        {i18n._('finance.code-write-off-note-required')}
      </p>
      <NoteField
        note={form.note}
        isNeeded
        onChange={(note) => {
          onChange({ note });
        }}
      />
    </div>
  );
}

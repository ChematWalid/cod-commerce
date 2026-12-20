import { type StoreScope, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { STATUS_NAME_MAX_LENGTH } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { REASON_DIALOG_TEST_ID } from '../constants';
import { useEditorForm } from '../hooks/use-editor-form';
import { type Editor, type FormField, type ReasonForm, reasonFormErrors } from '../model/forms';
import { saveCancelReason } from '../queries';
import { ColorPicker } from './color-fields';
import { EditorDialog } from './editor-dialog';
import { SwitchField } from './form-fields';

interface ReasonDialogProps {
  readonly scope: StoreScope | null;
  readonly editor: Editor<ReasonForm>;
  readonly onClose: () => void;
}

interface FieldsProps {
  readonly form: ReasonForm;
  readonly errors: ReadonlySet<FormField>;
  readonly pending: boolean;
  readonly change: (update: Partial<ReasonForm>) => void;
}

function ReasonFields({ form, errors, pending, change }: FieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <TextField
        label={i18n._('order-ops.field-name')}
        value={form.name}
        maxLength={STATUS_NAME_MAX_LENGTH}
        disabled={pending}
        errorId={errors.has('name') ? 'order-ops.error-name' : undefined}
        onChange={(event) => {
          change({ name: event.target.value });
        }}
      />
      <ColorPicker
        value={form.color}
        disabled={pending}
        onChange={(color) => {
          change({ color });
        }}
      />
      <SwitchField
        label={i18n._('order-ops.field-ask-note')}
        hint={i18n._('order-ops.field-ask-note-hint')}
        checked={form.askForNote}
        disabled={pending}
        onChange={(askForNote) => {
          change({ askForNote });
        }}
      />
    </>
  );
}

/** Add or edit a cancel reason: name, colour and whether cancelling with it asks for a note. */
export function ReasonDialog({ scope, editor, onClose }: ReasonDialogProps): ReactNode {
  const { form, errors, errorId, pending, change, onSave } = useEditorForm({
    editor,
    refusedOf: reasonFormErrors,
    write: (id, input: ReasonForm) => saveCancelReason(scope, id, input),
    doneId: 'order-ops.reason-saved',
    onClose,
  });
  return (
    <EditorDialog
      titleId={editor.mode === 'create' ? 'order-ops.reason-create-title' : 'order-ops.reason-edit-title'}
      testId={REASON_DIALOG_TEST_ID}
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <ReasonFields form={form} errors={errors} pending={pending} change={change} />
    </EditorDialog>
  );
}

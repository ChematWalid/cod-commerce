import { TextField, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import {
  CUSTOM_STATUS_KINDS,
  type CustomStatusKind,
  STATUS_DESCRIPTION_MAX_LENGTH,
  STATUS_NAME_MAX_LENGTH,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Label, RadioGroup, RadioGroupItem, Textarea } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { STATUS_DIALOG_TEST_ID } from '../constants';
import { useEditorForm } from '../hooks/use-editor-form';
import { type Editor, type FormField, type StatusForm, statusFormErrors } from '../model/forms';
import { saveCustomStatus } from '../queries';
import { ColorPicker } from './color-fields';
import { EditorDialog } from './editor-dialog';

/** The label and hint of each kind: an order status, or a Tracking label buyers never see. */
const KIND_LABEL_IDS: Readonly<Record<CustomStatusKind, string>> = {
  order: 'order-ops.kind-order',
  label: 'order-ops.kind-label',
};
const KIND_HINT_IDS: Readonly<Record<CustomStatusKind, string>> = {
  order: 'order-ops.kind-order-hint',
  label: 'order-ops.kind-label-hint',
};

interface FieldProps<Value> {
  readonly value: Value;
  readonly disabled: boolean;
  readonly onChange: (value: Value) => void;
}

function DescriptionField({ value, disabled, invalid, onChange }: FieldProps<string> & { readonly invalid: boolean }) {
  const { i18n } = useLingui();
  const id = useId();
  const errorId = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{i18n._('order-ops.field-description')}</Label>
      <Textarea
        id={id}
        value={value}
        disabled={disabled}
        maxLength={STATUS_DESCRIPTION_MAX_LENGTH}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {invalid && (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {i18n._('order-ops.error-description')}
        </p>
      )}
    </div>
  );
}

function KindField({ value, disabled, onChange }: FieldProps<CustomStatusKind>): ReactNode {
  const { i18n } = useLingui();
  const legendId = useId();
  return (
    <div className="grid gap-1.5">
      <span id={legendId} className="text-sm font-medium">
        {i18n._('order-ops.field-kind')}
      </span>
      <RadioGroup
        aria-labelledby={legendId}
        value={value}
        disabled={disabled}
        className="gap-1"
        onValueChange={(next) => {
          onChange(next === 'label' ? 'label' : 'order');
        }}
      >
        {CUSTOM_STATUS_KINDS.map((kind) => (
          <label key={kind} className="flex min-h-11 cursor-pointer items-start gap-2 py-1 text-sm">
            <RadioGroupItem value={kind} className="mt-1" />
            <span className="grid gap-0.5">
              {i18n._(KIND_LABEL_IDS[kind])}
              <span className="text-muted-foreground text-xs">{i18n._(KIND_HINT_IDS[kind])}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

interface StatusDialogProps {
  readonly scope: StoreScope | null;
  readonly editor: Editor<StatusForm>;
  readonly onClose: () => void;
}

interface FieldsProps {
  readonly form: StatusForm;
  readonly errors: ReadonlySet<FormField>;
  readonly pending: boolean;
  /** The kind is fixed once created: orders may hold an order status. */
  readonly kindLocked: boolean;
  readonly change: (update: Partial<StatusForm>) => void;
}

function StatusFields({ form, errors, pending, kindLocked, change }: FieldsProps): ReactNode {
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
      <DescriptionField
        value={form.description}
        disabled={pending}
        invalid={errors.has('description')}
        onChange={(description) => {
          change({ description });
        }}
      />
      <ColorPicker
        value={form.color}
        disabled={pending}
        onChange={(color) => {
          change({ color });
        }}
      />
      <KindField
        value={form.kind}
        disabled={pending || kindLocked}
        onChange={(kind) => {
          change({ kind });
        }}
      />
    </>
  );
}

/** Create or edit a custom status: name, description, colour (one of nine names) and kind. */
export function StatusDialog({ scope, editor, onClose }: StatusDialogProps): ReactNode {
  const { form, errors, errorId, pending, change, onSave } = useEditorForm({
    editor,
    refusedOf: statusFormErrors,
    write: (id, input: StatusForm) => saveCustomStatus(scope, id, input),
    doneId: 'order-ops.status-saved',
    onClose,
  });
  return (
    <EditorDialog
      titleId={editor.mode === 'create' ? 'order-ops.status-create-title' : 'order-ops.status-edit-title'}
      testId={STATUS_DIALOG_TEST_ID}
      pending={pending}
      errorId={errorId}
      onSave={onSave}
      onClose={onClose}
    >
      <StatusFields
        form={form}
        errors={errors}
        pending={pending}
        kindLocked={editor.mode !== 'create'}
        change={change}
      />
    </EditorDialog>
  );
}

import { useState } from 'react';
import type { Editor, FormField } from '../model/forms';
import { useSettingsWrite } from './use-settings-write';

interface EditorFormOptions<Form> {
  readonly editor: Editor<Form>;
  /** The fields to mark before sending (required and length only; the server checks everything). */
  readonly refusedOf: (form: Form) => ReadonlySet<FormField>;
  readonly write: (id: string | null, form: Form) => Promise<unknown>;
  readonly doneId: string;
  readonly onClose: () => void;
}

/** A dialog's form: its fields, the marked ones, the server's refusal, and a save that closes the dialog when done. */
export function useEditorForm<Form extends object>({
  editor,
  refusedOf,
  write,
  doneId,
  onClose,
}: EditorFormOptions<Form>) {
  const [form, setForm] = useState(editor.form);
  const [errors, setErrors] = useState<ReadonlySet<FormField>>(new Set());
  const [errorId, setErrorId] = useState<string | null>(null);
  const save = useSettingsWrite({
    write: (input: Form) => write(editor.id, input),
    doneId,
    onDone: onClose,
    onRefused: setErrorId,
  });
  return {
    form,
    errors,
    errorId,
    pending: save.isPending,
    change: (update: Partial<Form>): void => {
      setForm({ ...form, ...update });
    },
    onSave: (): void => {
      const refused = refusedOf(form);
      setErrors(refused);
      setErrorId(null);
      if (refused.size === 0) save.mutate(form);
    },
  };
}

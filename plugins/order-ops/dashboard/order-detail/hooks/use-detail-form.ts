import { useState } from 'react';
import type { DetailFormField } from '../model/forms';
import { useOrderWrite } from './use-order-write';

interface DetailFormOptions<Form> {
  readonly initial: Form;
  /** The fields to mark before sending (required and shape only; the server checks everything again). */
  readonly errorsOf: (form: Form) => ReadonlySet<DetailFormField>;
  readonly write: (form: Form) => Promise<unknown>;
  readonly doneId: string;
  readonly onClose: () => void;
  /** Also told of each refusal (a stale total names the fresh one). */
  readonly onRefused?: (error: unknown) => void;
}

/** A dialog's form: its fields, the marked ones, the server's refusal, and a save that closes the dialog when done. */
export function useDetailForm<Form extends object>({
  initial,
  errorsOf,
  write,
  doneId,
  onClose,
  onRefused,
}: DetailFormOptions<Form>) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<ReadonlySet<DetailFormField>>(new Set());
  const [errorId, setErrorId] = useState<string | null>(null);
  const save = useOrderWrite({
    write,
    doneId,
    onDone: onClose,
    onRefused: (messageId, error) => {
      setErrorId(messageId);
      onRefused?.(error);
    },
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
      const refused = errorsOf(form);
      setErrors(refused);
      setErrorId(null);
      if (refused.size === 0) save.mutate(form);
    },
  };
}

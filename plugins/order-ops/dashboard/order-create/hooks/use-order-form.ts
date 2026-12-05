import { useState } from 'react';
import { FIELD_ERROR_IDS, fieldErrorsOf, type FormField, type OrderForm } from '../model/form';

/** What a section of the form needs: the values, a way to change them, and the refusals to show. */
export interface FormBinding {
  readonly form: OrderForm;
  readonly patch: (update: Partial<OrderForm>) => void;
  /** The catalogue id of a field's refusal, once the agent has left the field (never while they are typing). */
  readonly errorOf: (field: FormField) => string | undefined;
  /** The blur handler of a field: from then on its refusal shows. */
  readonly touch: (field: FormField) => () => void;
}

/**
 * The form's values and which fields have been visited. A prefilled form (a duplicate or an edit) marks what is
 * already wrong at once, so an agent never meets a disabled button with nothing flagged.
 */
export function useOrderForm(initial: OrderForm): FormBinding {
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState<ReadonlySet<FormField>>(() =>
    initial.lines.length > 0 ? fieldErrorsOf(initial) : new Set(),
  );
  const errors = fieldErrorsOf(form);
  return {
    form,
    patch: (update) => {
      setForm((held) => ({ ...held, ...update }));
    },
    errorOf: (field) => (touched.has(field) && errors.has(field) ? FIELD_ERROR_IDS[field] : undefined),
    touch: (field) => () => {
      setTouched((held) => new Set(held).add(field));
    },
  };
}

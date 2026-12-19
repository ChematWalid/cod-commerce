import { wholeNumberOf } from '@cod/shared';
import { isoOfLocalInput } from './format';

/** The fields a dialog can mark as refused; each maps to its own message id. */
export type DetailFormField = 'reason' | 'note' | 'amount' | 'name' | 'phone' | 'date' | 'body' | 'status';

/** The message id of each field's refusal; the server's own rules are checked again on save. */
export const FIELD_ERROR_IDS: Readonly<Record<DetailFormField, string>> = {
  reason: 'order-ops.detail-error-reason',
  note: 'order-ops.detail-error-note',
  amount: 'order-ops.detail-error-amount',
  name: 'order-ops.detail-error-name',
  phone: 'order-ops.detail-error-phone',
  date: 'order-ops.detail-error-date',
  body: 'order-ops.detail-error-body',
  status: 'order-ops.detail-error-status',
};

export interface CancelForm {
  readonly reasonId: string;
  readonly note: string;
}

/** Which cancel fields are missing: a reason when the business requires one, a note when the reason asks for it. */
export function cancelFormErrors(
  form: CancelForm,
  rules: { readonly reasonRequired: boolean; readonly noteAsked: boolean },
): ReadonlySet<DetailFormField> {
  const errors = new Set<DetailFormField>();
  if (rules.reasonRequired && form.reasonId === '') errors.add('reason');
  if (rules.noteAsked && form.note.trim() === '') errors.add('note');
  return errors;
}

export interface DiscountForm {
  readonly amount: string;
  readonly note: string;
}

/** The amount must be a whole number of dinars above zero; the note must say why. The server caps the sum. */
export function discountFormErrors(form: DiscountForm): ReadonlySet<DetailFormField> {
  const errors = new Set<DetailFormField>();
  const amount = wholeNumberOf(form.amount);
  if (amount === null || amount === undefined || amount === 0) errors.add('amount');
  if (form.note.trim() === '') errors.add('note');
  return errors;
}

export interface ContactForm {
  readonly name: string;
  readonly phone: string;
  readonly address: string;
}

/** A name and a phone are needed; the server checks the phone's shape. */
export function contactFormErrors(form: ContactForm): ReadonlySet<DetailFormField> {
  const errors = new Set<DetailFormField>();
  if (form.name.trim() === '') errors.add('name');
  if (form.phone.trim() === '') errors.add('phone');
  return errors;
}

/** The callback time must be a date; the server refuses one in the past. */
export function scheduleFormErrors(localValue: string): ReadonlySet<DetailFormField> {
  return isoOfLocalInput(localValue) === null ? new Set<DetailFormField>(['date']) : new Set<DetailFormField>();
}

import {
  CUSTOM_STATUS_KINDS,
  type CustomStatusKind,
  STATUS_DESCRIPTION_MAX_LENGTH,
  STATUS_NAME_MAX_LENGTH,
  type StatusColor,
} from '@cod/shared';
import type { CancelReasonDto, CustomStatusDto } from '../dto';
import { DEFAULT_STATUS_COLOR, statusColorOf } from './colors';

/** What the custom status dialog edits; "active" is switched on the row, and a new status starts active. */
export interface StatusForm {
  readonly name: string;
  readonly description: string;
  readonly color: StatusColor;
  readonly kind: CustomStatusKind;
}

/** What the cancel reason dialog edits. */
export interface ReasonForm {
  readonly name: string;
  readonly color: StatusColor;
  readonly askForNote: boolean;
}

/** A field the dialog marks refused before sending; the server checks everything again (ADR 0017). */
export type FormField = 'name' | 'description';

export const NEW_STATUS_FORM: StatusForm = { name: '', description: '', color: DEFAULT_STATUS_COLOR, kind: 'order' };
export const NEW_REASON_FORM: ReasonForm = { name: '', color: DEFAULT_STATUS_COLOR, askForNote: false };

const kindOf = (value: string): CustomStatusKind => CUSTOM_STATUS_KINDS.find((kind) => kind === value) ?? 'order';

/** The dialog's form for an existing status. */
export const statusFormOf = (row: CustomStatusDto): StatusForm => ({
  name: row.name,
  description: row.description,
  color: statusColorOf(row.color),
  kind: kindOf(row.kind),
});

/** The dialog's form for an existing reason. */
export const reasonFormOf = (row: CancelReasonDto): ReasonForm => ({
  name: row.name,
  color: statusColorOf(row.color),
  askForNote: row.askForNote,
});

const nameRefused = (name: string): boolean => {
  const trimmed = name.trim();
  return trimmed === '' || trimmed.length > STATUS_NAME_MAX_LENGTH;
};

/** The status fields to mark: a blank or too long name, a too long description (the shared limits). */
export function statusFormErrors(form: StatusForm): ReadonlySet<FormField> {
  const errors = new Set<FormField>();
  if (nameRefused(form.name)) errors.add('name');
  if (form.description.trim().length > STATUS_DESCRIPTION_MAX_LENGTH) errors.add('description');
  return errors;
}

/** The reason fields to mark: a blank or too long name. */
export const reasonFormErrors = (form: ReasonForm): ReadonlySet<FormField> =>
  new Set<FormField>(nameRefused(form.name) ? ['name'] : []);

/** The row a dialog edits: `'new'` for a create, a row for an edit, null while closed. */
export type DialogTarget<Row> = 'new' | Row | null;

/** An open dialog: create or edit, the edited id, and the form it starts from. */
export interface Editor<Form> {
  readonly mode: 'create' | 'edit';
  readonly id: string | null;
  readonly form: Form;
}

/** The dialog `target` opens, or null when it is closed. */
export function editorOf<Row extends { readonly id: string }, Form>(
  target: DialogTarget<Row>,
  blank: Form,
  formOf: (row: Row) => Form,
): Editor<Form> | null {
  if (target === null) return null;
  if (target === 'new') return { mode: 'create', id: null, form: blank };
  return { mode: 'edit', id: target.id, form: formOf(target) };
}

import { type CarrierField, validateCarrierFields } from '@cod/shared';
import { CarrierFieldsError } from './errors';

type Values = Readonly<Record<string, string>>;

/** What an account already holds; a first connection holds nothing. */
export interface StoredFields {
  readonly config: Values;
  /** The value of the form's `member` field, kept in its own column. */
  readonly assigneeId: string | null;
  readonly credentialKeys: readonly string[];
}

/** What a save writes. */
export interface FieldsPlan {
  /** Only the credentials that were typed; an omitted one keeps its stored value (D5104). */
  readonly credentials: Values;
  /** Whether a credential the carrier is asked with was typed. */
  readonly isNewLogin: boolean;
  /** The whole new config, without the `member` field. */
  readonly config: Values;
  readonly assigneeId: string | null;
  /** The member this request names, to be checked; null when it names none. */
  readonly newAssigneeId: string | null;
}

/** The optional config fields sent blank: the merchant emptied them. */
function clearedKeys(form: readonly CarrierField[], values: Values): Set<string> {
  const blank = new Set(Object.keys(values).filter((key) => values[key]?.trim() === ''));
  return new Set(
    form.filter((field) => field.group === 'config' && !field.required && blank.has(field.key)).map(({ key }) => key),
  );
}

/**
 * The stored credentials must be typed again when a URL of the form changes: they are sent there, and a member who may
 * edit an account but never read its secrets could otherwise point it at a server of their own.
 */
function assertRetyped(form: readonly CarrierField[], before: Values, after: Values, stored: readonly string[]): void {
  const moved = form.some(
    (field) => field.kind === 'url' && Object.hasOwn(after, field.key) && after[field.key] !== before[field.key],
  );
  if (!moved) return;
  const missing = form.filter(({ key }) => stored.includes(key) && !Object.hasOwn(after, key));
  if (missing.length > 0) throw new CarrierFieldsError(missing.map(({ key }) => ({ field: key, problem: 'required' })));
}

/**
 * Checks typed connect form values and merges them into what the account holds.
 *
 * @throws {CarrierFieldsError} naming every refused field.
 */
export function planFields(form: readonly CarrierField[], values: Values, stored: StoredFields): FieldsPlan {
  const memberKey = form.find((field) => field.kind === 'member')?.key;
  const before: Values = configOf(form, stored);
  const known = new Set([...Object.keys(before), ...stored.credentialKeys]);
  const checked = validateCarrierFields(form, values, known);
  if (!checked.ok) throw new CarrierFieldsError(checked.problems);
  const cleared = clearedKeys(form, values);
  const merged = Object.fromEntries(
    Object.entries({ ...before, ...checked.config }).filter(([key]) => !cleared.has(key)),
  );
  assertRetyped(form, before, { ...merged, ...checked.credentials }, stored.credentialKeys);
  const member = (from: Values): string | null => (memberKey === undefined ? null : (from[memberKey] ?? null));
  return {
    credentials: checked.credentials,
    isNewLogin: form.some((field) => field.signsWebhooksOnly !== true && Object.hasOwn(checked.credentials, field.key)),
    config: Object.fromEntries(Object.entries(merged).filter(([key]) => key !== memberKey)),
    assigneeId: member(merged),
    newAssigneeId: member(checked.config),
  };
}

/** The keys whose values differ, each side's own included; for the activity log, which names fields and never values. */
export const changedKeys = (
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): string[] => Object.keys({ ...before, ...after }).filter((key) => before[key] !== after[key]);

/** The config values by field key as the form shows them, the `member` field included. */
export function configOf(
  form: readonly CarrierField[],
  { config, assigneeId }: Omit<StoredFields, 'credentialKeys'>,
): Values {
  const memberKey = form.find((field) => field.kind === 'member')?.key;
  return memberKey === undefined || assigneeId === null ? config : { ...config, [memberKey]: assigneeId };
}

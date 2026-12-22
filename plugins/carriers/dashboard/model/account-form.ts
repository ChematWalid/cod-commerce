import {
  CARRIER_ACCOUNT_ERROR_CODES as C,
  CARRIER_LIMITS,
  type CarrierAccountCreate,
  type CarrierAccountDetails,
  type CarrierAccountUpdate,
  type CarrierCredentialView,
  type CarrierField,
  type CarrierFieldProblem,
  isolateLtr,
  MONEY_MAX_DZD,
  wholeNumberOf,
} from '@cod/shared';
import type { FormSystem } from './catalogue';
import { CarriersApiError } from './errors';

const NUMBER_MAX = {
  overweightAllowanceKg: CARRIER_LIMITS.weightKgMax,
  overweightRate: MONEY_MAX_DZD,
  volumetricAllowance: CARRIER_LIMITS.weightKgMax,
} as const;

/** One of the optional whole numbers of the form. */
export type NumberKey = keyof typeof NUMBER_MAX;
export const NUMBER_KEYS = Object.keys(NUMBER_MAX) as NumberKey[];

/** The connect and edit form as typed; numbers stay text until they are sent. */
export interface AccountForm extends Readonly<Record<NumberKey, string>> {
  readonly name: string;
  readonly autoValidate: boolean;
  readonly writeOpeningNote: boolean;
  readonly openingAllowed: boolean;
  /** The adapter's fields by key; a stored credential is never among them until it is typed again. */
  readonly fields: Readonly<Record<string, string>>;
}

/** Message ids by input: a setting's own name, or {@link fieldErrorKey} for an adapter field. */
export type FormErrors = Readonly<Record<string, string>>;

export const fieldErrorKey = (key: string): string => `field:${key}`;

export const newAccountForm = (): AccountForm => ({
  name: '',
  autoValidate: false,
  writeOpeningNote: false,
  openingAllowed: true,
  overweightAllowanceKg: '',
  overweightRate: '',
  volumetricAllowance: '',
  fields: {},
});

const textOf = (value: number | null): string => (value === null ? '' : String(value));

export const formOfAccount = (account: CarrierAccountDetails): AccountForm => ({
  name: account.name,
  autoValidate: account.autoValidate,
  writeOpeningNote: account.writeOpeningNote,
  openingAllowed: account.openingAllowed,
  overweightAllowanceKg: textOf(account.overweightAllowanceKg),
  overweightRate: textOf(account.overweightRate),
  volumetricAllowance: textOf(account.volumetricAllowance),
  fields: account.config,
});

const numberOf = (form: AccountForm, key: NumberKey): number | null =>
  wholeNumberOf(form[key], NUMBER_MAX[key]) ?? null;

/** The `POST` body; blank fields and a blank name are left out, so the server names what is missing. */
export function createBodyOf(form: AccountForm, system: Pick<FormSystem, 'key' | 'validation'>): CarrierAccountCreate {
  const name = form.name.trim();
  return {
    system: system.key,
    ...(name === '' ? {} : { name }),
    autoValidate: system.validation && form.autoValidate,
    writeOpeningNote: form.writeOpeningNote,
    openingAllowed: form.openingAllowed,
    overweightAllowanceKg: numberOf(form, 'overweightAllowanceKg'),
    overweightRate: numberOf(form, 'overweightRate'),
    volumetricAllowance: numberOf(form, 'volumetricAllowance'),
    fields: Object.fromEntries(Object.entries(form.fields).filter(([, value]) => value.trim() !== '')),
  };
}

/** The `PATCH` body: only what differs from `before`, so an untouched secret keeps its stored value. */
export function updateBodyOf(form: AccountForm, before: AccountForm): CarrierAccountUpdate {
  const settings = (['name', 'autoValidate', 'writeOpeningNote', 'openingAllowed'] as const)
    .filter((key) => form[key] !== before[key])
    .map((key) => [key, form[key]]);
  const numbers = NUMBER_KEYS.filter((key) => form[key] !== before[key]).map((key) => [key, numberOf(form, key)]);
  const fields = Object.entries(form.fields).filter(([key, value]) => value !== (before.fields[key] ?? ''));
  return {
    ...(Object.fromEntries([...settings, ...numbers]) as CarrierAccountUpdate),
    ...(fields.length === 0 ? {} : { fields: Object.fromEntries(fields) }),
  };
}

/** Whether an address the credentials are sent to changed, so the server asks for them again. */
export const urlChanged = (fields: readonly CarrierField[], form: AccountForm, before: AccountForm): boolean =>
  fields.some(({ key, kind }) => kind === 'url' && (form.fields[key] ?? '') !== (before.fields[key] ?? ''));

/** What the form can say before asking the server: a number it could not send, and an emptied name. */
export function formErrorsOf(form: AccountForm, mode: 'connect' | 'edit'): FormErrors {
  const numbers = NUMBER_KEYS.filter((key) => wholeNumberOf(form[key], NUMBER_MAX[key]) === undefined);
  const unnamed = mode === 'edit' && form.name.trim() === '';
  return {
    ...(unnamed ? { name: 'carriers.field-required' } : {}),
    ...Object.fromEntries(numbers.map((key): [string, string] => [key, 'carriers.field-number'])),
  };
}

/** The note under a stored credential, or null when none is stored. */
export function savedSecretOf(
  view: CarrierCredentialView | undefined,
): { readonly id: string; readonly values?: Readonly<Record<string, string>> } | null {
  if (view?.isSet !== true) return null;
  if (view.last4 === null) return { id: 'carriers.secret-saved' };
  return { id: 'carriers.secret-saved-last4', values: { last4: isolateLtr(view.last4) } };
}

const PROBLEM_IDS: Readonly<Record<CarrierFieldProblem, string>> = {
  required: 'carriers.field-required',
  too_long: 'carriers.field-too-long',
  format: 'carriers.field-format',
  unknown: 'carriers.field-unknown',
};

/** The API's refusal on the inputs it names; empty when it names none. */
export function errorsOfRefusal(error: unknown, fields: readonly CarrierField[]): FormErrors {
  if (!(error instanceof CarriersApiError)) return {};
  if (error.code === C.ASSIGNEE_NOT_ELIGIBLE) {
    const member = fields.find((field) => field.kind === 'member');
    return member === undefined ? {} : { [fieldErrorKey(member.key)]: 'carriers.error-assignee' };
  }
  return Object.fromEntries(
    error.fields.map(({ field, problem }) => {
      const isUrl = problem === 'format' && fields.find(({ key }) => key === field)?.kind === 'url';
      return [fieldErrorKey(field), isUrl ? 'carriers.field-url' : PROBLEM_IDS[problem]];
    }),
  );
}

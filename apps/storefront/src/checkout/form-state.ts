import {
  BUYER_ADDRESS_MAX,
  BUYER_NAME_MAX,
  BUYER_NOTE_MAX,
  CHECKOUT_FIELD_ERRORS,
  type CheckoutField,
  type DeliveryType,
  normalizeBuyerPhone,
  type StorefrontMessageKey,
  type WilayaCode,
} from '@cod/shared';

/** The delivery facts of the chosen commune, from the store's geo data (P3.S1). */
export interface CommuneChoice {
  /** The commune's ONS code as text, as a quote destination names it. */
  readonly townOns: string;
  readonly isStopdesk: boolean;
  readonly isHomeDelivery: boolean;
}

/** What the buyer has entered in the COD form. */
export interface FormValues {
  readonly name: string;
  readonly phone: string;
  readonly address: string;
  readonly note: string;
  readonly provinceCode: WilayaCode | null;
  readonly commune: CommuneChoice | null;
  readonly deliveryType: DeliveryType;
}

/** A field error message key, `checkout.error.<field>.<reason>`. */
export type CheckoutErrorKey = Extract<StorefrontMessageKey, `checkout.error.${string}`>;

/** The error shown under each field, if any. */
export type FieldErrors = Readonly<Partial<Record<CheckoutField, CheckoutErrorKey>>>;

/** The form: the values, the errors shown, whether this store asks for an address, and whether Confirm was tapped. */
export interface FormState {
  readonly values: FormValues;
  readonly errors: FieldErrors;
  readonly requireAddress: boolean;
  /** Set by the first Confirm: from then on the error summary lists every error the form shows. */
  readonly submitted: boolean;
}

/** A free-text field of the form. */
export type TextField = 'name' | 'phone' | 'address' | 'note';

/** What the buyer did. */
export type FormAction =
  | { readonly type: 'edit'; readonly field: TextField; readonly value: string }
  | { readonly type: 'blur'; readonly field: CheckoutField }
  | { readonly type: 'selectWilaya'; readonly provinceCode: WilayaCode | null }
  | { readonly type: 'selectCommune'; readonly commune: CommuneChoice | null }
  | { readonly type: 'selectDelivery'; readonly deliveryType: DeliveryType }
  | { readonly type: 'validateAll' };

/** How a form starts: the section's delivery type and the store's address rule. */
export interface FormStart {
  readonly defaultDeliveryType: DeliveryType;
  readonly requireAddress: boolean;
}

/** An empty form. */
export function initialFormState({ defaultDeliveryType, requireAddress }: FormStart): FormState {
  return {
    values: {
      name: '',
      phone: '',
      address: '',
      note: '',
      provinceCode: null,
      commune: null,
      deliveryType: defaultDeliveryType,
    },
    errors: {},
    requireAddress,
    submitted: false,
  };
}

function errorKey<F extends CheckoutField>(
  field: F,
  reason: (typeof CHECKOUT_FIELD_ERRORS)[F][number],
): CheckoutErrorKey {
  // Every (field, reason) pair of CHECKOUT_FIELD_ERRORS has a catalogue message (shared i18n tests).
  return `checkout.error.${field}.${reason}` as CheckoutErrorKey;
}

/** Every field error key, for the labels the server writes once per page. */
export function checkoutErrorKeys(): readonly CheckoutErrorKey[] {
  const fields = Object.keys(CHECKOUT_FIELD_ERRORS) as CheckoutField[];
  return fields.flatMap((field) => CHECKOUT_FIELD_ERRORS[field].map((reason) => errorKey(field, reason)));
}

function textError(text: string, max: number, required: boolean): 'empty' | 'length' | undefined {
  if (required && text.trim() === '') return 'empty';
  return text.length > max ? 'length' : undefined;
}

/** The text fields' limits; the address is required only when the store asks for it. */
const TEXT_RULES: Readonly<Record<'name' | 'address' | 'note', { readonly max: number; readonly required: boolean }>> =
  {
    name: { max: BUYER_NAME_MAX, required: true },
    address: { max: BUYER_ADDRESS_MAX, required: true },
    note: { max: BUYER_NOTE_MAX, required: false },
  };

/** Whether the buyer must fill `field`: the note never, the address only when the store asks for it. */
export function isRequired(field: CheckoutField, state: FormState): boolean {
  if (field === 'address') return state.requireAddress;
  return field === 'name' || field === 'note' ? TEXT_RULES[field].required : true;
}

function textFieldError(field: 'name' | 'address' | 'note', state: FormState): CheckoutErrorKey | undefined {
  if (field === 'address' && !state.requireAddress) return undefined;
  const rule = TEXT_RULES[field];
  const reason = textError(state.values[field], rule.max, rule.required);
  return reason === undefined ? undefined : errorKey(field, reason);
}

/** The error of one field for the current values, or none. */
function fieldError(field: CheckoutField, state: FormState): CheckoutErrorKey | undefined {
  const { values } = state;
  switch (field) {
    case 'phone': {
      const phone = normalizeBuyerPhone(values.phone);
      return phone.ok ? undefined : errorKey('phone', phone.reason);
    }
    case 'wilaya':
      return values.provinceCode === null ? errorKey('wilaya', 'empty') : undefined;
    case 'commune':
      return values.commune === null ? errorKey('commune', 'empty') : undefined;
    default:
      return textFieldError(field, state);
  }
}

function withError(errors: FieldErrors, field: CheckoutField, key: CheckoutErrorKey | undefined): FieldErrors {
  const others: FieldErrors = Object.fromEntries(Object.entries(errors).filter(([name]) => name !== field));
  return key === undefined ? others : { ...others, [field]: key };
}

/** Re-checks `field` only when it already shows an error, so typing never raises a new one before blur. */
function recheck(state: FormState, field: CheckoutField): FormState {
  if (state.errors[field] === undefined) return state;
  return { ...state, errors: withError(state.errors, field, fieldError(field, state)) };
}

/** Which delivery types the chosen commune offers; before a commune is chosen both are open (the quote decides). */
export function deliveryAvailability(commune: CommuneChoice | null): Readonly<Record<DeliveryType, boolean>> {
  if (commune === null) return { home: true, desk: true };
  return { home: commune.isHomeDelivery, desk: commune.isStopdesk };
}

/** `current` when the commune offers it, else the other type when that one is offered. */
function deliveryTypeFor(commune: CommuneChoice | null, current: DeliveryType): DeliveryType {
  const open = deliveryAvailability(commune);
  if (open[current]) return current;
  const other: DeliveryType = current === 'home' ? 'desk' : 'home';
  return open[other] ? other : current;
}

function allErrors(state: FormState): FieldErrors {
  const fields = Object.keys(CHECKOUT_FIELD_ERRORS) as CheckoutField[];
  return fields.reduce<FieldErrors>((errors, field) => withError(errors, field, fieldError(field, state)), {});
}

function withValues(state: FormState, values: Partial<FormValues>): FormState {
  return { ...state, values: { ...state.values, ...values } };
}

function selectCommune(state: FormState, commune: CommuneChoice | null): FormState {
  const deliveryType = deliveryTypeFor(commune, state.values.deliveryType);
  return recheck(withValues(state, { commune, deliveryType }), 'commune');
}

/** The form after `action`; pure, so the browser and the tests run the same rules. */
export function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'edit':
      return recheck(withValues(state, { [action.field]: action.value }), action.field);
    case 'blur':
      return { ...state, errors: withError(state.errors, action.field, fieldError(action.field, state)) };
    case 'selectWilaya': {
      const next = withValues(state, { provinceCode: action.provinceCode, commune: null });
      return recheck(next, 'wilaya');
    }
    case 'selectCommune':
      return selectCommune(state, action.commune);
    case 'selectDelivery':
      return deliveryAvailability(state.values.commune)[action.deliveryType]
        ? withValues(state, { deliveryType: action.deliveryType })
        : state;
    case 'validateAll':
      return { ...state, errors: allErrors(state), submitted: true };
  }
}

/** Whether every field is valid, so the form may be submitted once the quote allows it. */
export function isFormComplete(state: FormState): boolean {
  return Object.keys(allErrors(state)).length === 0;
}

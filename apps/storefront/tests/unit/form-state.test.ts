import { describe, expect, it } from 'vitest';
import {
  type CommuneChoice,
  deliveryAvailability,
  type FormAction,
  formReducer,
  type FormState,
  initialFormState,
  isRequired,
  isFormComplete,
} from '../../src/checkout/form-state';

const DESK_AND_HOME: CommuneChoice = { townOns: '1601', isStopdesk: true, isHomeDelivery: true };
const HOME_ONLY: CommuneChoice = { townOns: '1602', isStopdesk: false, isHomeDelivery: true };
const DESK_ONLY: CommuneChoice = { townOns: '1603', isStopdesk: true, isHomeDelivery: false };

function run(state: FormState, ...actions: FormAction[]): FormState {
  return actions.reduce(formReducer, state);
}

const start = (): FormState => initialFormState({ defaultDeliveryType: 'home', requireAddress: false });

describe('cod form reducer', () => {
  it('flags a landline as not a mobile when the phone field loses focus', () => {
    // Arrange
    const state = run(start(), { type: 'edit', field: 'phone', value: '0251234567' });
    // Act
    const next = formReducer(state, { type: 'blur', field: 'phone' });
    // Assert
    expect(next.errors.phone).toBe('checkout.error.phone.not_mobile');
  });

  it('shows no error while the buyer is still typing a field never blurred', () => {
    // Act
    const next = run(start(), { type: 'edit', field: 'phone', value: '055' });
    // Assert
    expect(next.errors.phone).toBeUndefined();
  });

  it('clears a shown error as soon as the field becomes valid', () => {
    // Arrange
    const state = run(start(), { type: 'edit', field: 'phone', value: '055' }, { type: 'blur', field: 'phone' });
    // Act
    const next = formReducer(state, { type: 'edit', field: 'phone', value: '0551234567' });
    // Assert
    expect(state.errors.phone).toBe('checkout.error.phone.length');
    expect(next.errors.phone).toBeUndefined();
  });

  it('forces home delivery when the chosen commune has no desk', () => {
    // Arrange
    const state = run(
      start(),
      { type: 'selectWilaya', provinceCode: '16' },
      { type: 'selectDelivery', deliveryType: 'desk' },
    );
    // Act
    const next = formReducer(state, { type: 'selectCommune', commune: HOME_ONLY });
    // Assert
    expect(state.values.deliveryType).toBe('desk');
    expect(next.values.deliveryType).toBe('home');
    expect(deliveryAvailability(next.values.commune)).toEqual({ home: true, desk: false });
  });

  it('forces desk delivery when the chosen commune has no home delivery', () => {
    // Act
    const next = run(
      start(),
      { type: 'selectWilaya', provinceCode: '16' },
      { type: 'selectCommune', commune: DESK_ONLY },
    );
    // Assert
    expect(next.values.deliveryType).toBe('desk');
  });

  it('refuses a delivery type the chosen commune does not offer', () => {
    // Arrange
    const state = run(
      start(),
      { type: 'selectWilaya', provinceCode: '16' },
      { type: 'selectCommune', commune: HOME_ONLY },
    );
    // Act
    const next = formReducer(state, { type: 'selectDelivery', deliveryType: 'desk' });
    // Assert
    expect(next.values.deliveryType).toBe('home');
  });

  it('forgets the commune when the wilaya changes', () => {
    // Arrange
    const state = run(
      start(),
      { type: 'selectWilaya', provinceCode: '16' },
      { type: 'selectCommune', commune: DESK_AND_HOME },
    );
    // Act
    const next = formReducer(state, { type: 'selectWilaya', provinceCode: '31' });
    // Assert
    expect(next.values.commune).toBeNull();
    expect(next.values.provinceCode).toBe('31');
  });

  it('starts on the section default delivery type', () => {
    // Act
    const state = initialFormState({ defaultDeliveryType: 'desk', requireAddress: false });
    // Assert
    expect(state.values.deliveryType).toBe('desk');
  });

  it('reports every missing field on submit, the address only when the store asks for it', () => {
    // Arrange
    const withAddress = initialFormState({ defaultDeliveryType: 'home', requireAddress: true });
    // Act
    const next = formReducer(withAddress, { type: 'validateAll' });
    const withoutAddress = formReducer(start(), { type: 'validateAll' });
    // Assert
    expect(next.errors).toEqual({
      name: 'checkout.error.name.empty',
      phone: 'checkout.error.phone.empty',
      wilaya: 'checkout.error.wilaya.empty',
      commune: 'checkout.error.commune.empty',
      address: 'checkout.error.address.empty',
    });
    expect(withoutAddress.errors.address).toBeUndefined();
  });

  it('refuses a note longer than the note limit', () => {
    // Act
    const next = run(
      start(),
      { type: 'edit', field: 'note', value: 'x'.repeat(2001) },
      { type: 'blur', field: 'note' },
    );
    // Assert
    expect(next.errors.note).toBe('checkout.error.note.length');
  });

  it('is complete once name, mobile, wilaya and commune are filled', () => {
    // Act
    const state = run(
      start(),
      { type: 'edit', field: 'name', value: 'Amina B.' },
      { type: 'edit', field: 'phone', value: '0551234567' },
      { type: 'selectWilaya', provinceCode: '16' },
      { type: 'selectCommune', commune: DESK_AND_HOME },
    );
    // Assert
    expect(isFormComplete(state)).toBe(true);
    expect(isFormComplete(start())).toBe(false);
  });
});

describe('Confirm on an incomplete form (#454)', () => {
  it('shows every required error at once and opens the error summary', () => {
    // Act
    const state = run(start(), { type: 'validateAll' });
    // Assert
    expect(state.submitted).toBe(true);
    expect(Object.keys(state.errors)).toEqual(['name', 'phone', 'wilaya', 'commune']);
  });

  it('keeps the summary closed while the buyer only blurs fields', () => {
    expect(run(start(), { type: 'blur', field: 'name' }).submitted).toBe(false);
  });
});

describe('isRequired', () => {
  it('requires every field but the note, and the address only when the store asks for it', () => {
    // Arrange
    const withAddress = initialFormState({ defaultDeliveryType: 'home', requireAddress: true });
    // Act
    const required = (['name', 'phone', 'wilaya', 'commune', 'note'] as const).map((field) =>
      isRequired(field, start()),
    );
    // Assert
    expect(required).toEqual([true, true, true, true, false]);
    expect(isRequired('address', start())).toBe(false);
    expect(isRequired('address', withAddress)).toBe(true);
  });
});

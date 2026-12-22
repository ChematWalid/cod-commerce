import { type CarrierAccountDetails, type CarrierField, CARRIER_ACCOUNT_ERROR_CODES } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  createBodyOf,
  errorsOfRefusal,
  formErrorsOf,
  formOfAccount,
  newAccountForm,
  savedSecretOf,
  updateBodyOf,
  urlChanged,
} from '../../../dashboard/model/account-form';
import { CarriersApiError } from '../../../dashboard/model/errors';

const field = (key: string, kind: CarrierField['kind'], group: CarrierField['group']): CarrierField => ({
  key,
  kind,
  group,
  label: { ar: key, en: key },
  required: true,
  maxLength: 100,
});

const FIELDS = [
  field('baseUrl', 'url', 'config'),
  field('apiId', 'text', 'credential'),
  field('token', 'secret', 'credential'),
];
const SYSTEM = { key: 'demo', fields: FIELDS, validation: true, volumetric: false };

const ACCOUNT: CarrierAccountDetails = {
  id: '9',
  system: 'demo',
  name: 'Main',
  status: 'active',
  autoValidate: false,
  writeOpeningNote: false,
  openingAllowed: true,
  overweightAllowanceKg: 5,
  overweightRate: null,
  volumetricAllowance: null,
  refundRates: { home: null, desk: null },
  assignee: null,
  config: { baseUrl: 'https://api.example.com' },
  credentials: { apiId: { isSet: true, last4: null }, token: { isSet: true, last4: '1234' } },
  webhookKey: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('account form', () => {
  it('prefills the config of an account and never a credential', () => {
    const form = formOfAccount(ACCOUNT);

    expect(form.fields).toEqual({ baseUrl: 'https://api.example.com' });
    expect(form.overweightAllowanceKg).toBe('5');
    expect(form.overweightRate).toBe('');
  });

  it('sends a new account without a blank name, number or field', () => {
    const form = { ...newAccountForm(), name: '  ', overweightRate: '50', fields: { apiId: 'a', token: '' } };

    expect(createBodyOf(form, SYSTEM)).toEqual({
      system: 'demo',
      autoValidate: false,
      writeOpeningNote: false,
      openingAllowed: true,
      overweightAllowanceKg: null,
      overweightRate: 50,
      volumetricAllowance: null,
      fields: { apiId: 'a' },
    });
  });

  it('never asks to validate on dispatch with a system that cannot', () => {
    const form = { ...newAccountForm(), autoValidate: true };

    expect(createBodyOf(form, { ...SYSTEM, validation: false }).autoValidate).toBe(false);
  });

  it('sends only what changed, and leaves an untouched secret out', () => {
    const before = formOfAccount(ACCOUNT);
    const after = { ...before, name: 'Second', overweightAllowanceKg: '' };

    expect(updateBodyOf(after, before)).toEqual({ name: 'Second', overweightAllowanceKg: null });
  });

  it('sends a typed secret and an emptied config value', () => {
    const before = formOfAccount(ACCOUNT);
    const after = { ...before, fields: { baseUrl: '', token: 'new-value' } };

    expect(updateBodyOf(after, before)).toEqual({ fields: { baseUrl: '', token: 'new-value' } });
  });

  it('sends nothing when nothing changed', () => {
    const form = formOfAccount(ACCOUNT);

    expect(updateBodyOf(form, form)).toEqual({});
  });

  it('says when a URL field changed, so the credentials must be typed again', () => {
    const before = formOfAccount(ACCOUNT);

    expect(urlChanged(FIELDS, before, before)).toBe(false);
    expect(urlChanged(FIELDS, { ...before, fields: { baseUrl: 'https://other.example.com' } }, before)).toBe(true);
  });

  it('refuses a number that is not whole, and a blank name on an edit only', () => {
    const form = { ...newAccountForm(), overweightRate: '1.5', volumetricAllowance: 'x' };

    expect(Object.keys(formErrorsOf(form, 'connect'))).toEqual(['overweightRate', 'volumetricAllowance']);
    expect(Object.keys(formErrorsOf(newAccountForm(), 'edit'))).toEqual(['name']);
  });

  it('shows the last four characters of a stored credential only when the server gave them', () => {
    expect(savedSecretOf({ isSet: true, last4: '1234' })?.id).toBe('carriers.secret-saved-last4');
    expect(savedSecretOf({ isSet: true, last4: null })?.id).toBe('carriers.secret-saved');
    expect(savedSecretOf({ isSet: false, last4: null })).toBeNull();
    expect(savedSecretOf(undefined)).toBeNull();
  });

  it("puts the API's field problems on their fields", () => {
    const error = new CarriersApiError(400, CARRIER_ACCOUNT_ERROR_CODES.FIELDS_INVALID, [
      { field: 'token', problem: 'required' },
      { field: 'baseUrl', problem: 'format' },
    ]);

    expect(errorsOfRefusal(error, FIELDS)).toEqual({
      'field:token': 'carriers.field-required',
      'field:baseUrl': 'carriers.field-url',
    });
  });

  it('puts an ineligible assignee on the member field', () => {
    const error = new CarriersApiError(422, CARRIER_ACCOUNT_ERROR_CODES.ASSIGNEE_NOT_ELIGIBLE);
    const fields = [field('member', 'member', 'config')];

    expect(errorsOfRefusal(error, fields)).toEqual({ 'field:member': 'carriers.error-assignee' });
  });
});

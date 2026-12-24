import { describe, expect, it } from 'vitest';
import { planFields, type StoredFields } from '../../domain/account-fields';
import { CarrierFieldsError } from '../../domain/errors';
import { FAKE_FORM } from '../fixtures/fake-carrier';

const NOTHING: StoredFields = { config: {}, assigneeId: null, credentialKeys: [] };
const STORED: StoredFields = {
  config: { baseUrl: 'https://api.example.dz', branch: 'north' },
  assigneeId: '12',
  credentialKeys: ['token', 'webhookSecret'],
};

const problemsOf = (values: Record<string, string>, stored: StoredFields): unknown => {
  try {
    planFields(FAKE_FORM, values, stored);
  } catch (error: unknown) {
    if (error instanceof CarrierFieldsError) return error.problems;
    throw error;
  }
  return null;
};

describe('planFields (D5103, D5104)', () => {
  it('splits a first connection into credentials, config and the member who delivers', () => {
    // Act
    const plan = planFields(FAKE_FORM, { token: 's3cret', baseUrl: 'https://api.example.dz', courier: '7' }, NOTHING);

    // Assert
    expect(plan).toEqual({
      credentials: { token: 's3cret' },
      isNewLogin: true,
      config: { baseUrl: 'https://api.example.dz' },
      assigneeId: '7',
      newAssigneeId: '7',
    });
  });

  it('names a missing required field and an unknown key, and repeats no value', () => {
    // Act
    const problems = problemsOf({ baseUrl: 'https://api.example.dz', nope: 'leaky-value' }, NOTHING);

    // Assert
    expect(problems).toEqual([
      { field: 'nope', problem: 'unknown' },
      { field: 'token', problem: 'required' },
    ]);
  });

  it('keeps everything stored that an edit leaves out', () => {
    // Act
    const plan = planFields(FAKE_FORM, { branch: 'south' }, STORED);

    // Assert
    expect(plan).toEqual({
      credentials: {},
      isNewLogin: false,
      config: { baseUrl: 'https://api.example.dz', branch: 'south' },
      assigneeId: '12',
      newAssigneeId: null,
    });
  });

  it('clears an optional config value sent blank, and never a required one or a secret', () => {
    // Act
    const plan = planFields(FAKE_FORM, { branch: ' ', courier: '', baseUrl: '', webhookSecret: '' }, STORED);

    // Assert
    expect(plan).toEqual({
      credentials: {},
      isNewLogin: false,
      config: { baseUrl: 'https://api.example.dz' },
      assigneeId: null,
      newAssigneeId: null,
    });
  });

  it('asks for every stored credential again when the URL they are sent to changes', () => {
    // Arrange: else a member who may edit, but never read, a token could have it sent to a server of their own
    const elsewhere = { baseUrl: 'https://elsewhere.example.com' };

    // Act and assert
    expect(problemsOf(elsewhere, STORED)).toEqual([
      { field: 'token', problem: 'required' },
      { field: 'webhookSecret', problem: 'required' },
    ]);
    expect(problemsOf({ ...elsewhere, token: 'new', webhookSecret: 'new' }, STORED)).toBeNull();
    expect(problemsOf({ baseUrl: 'https://api.example.dz' }, STORED)).toBeNull();
  });
});

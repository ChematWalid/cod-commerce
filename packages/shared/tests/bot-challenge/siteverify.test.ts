import { describe, expect, it } from 'vitest';
import {
  type ChallengeExpectation,
  classifySiteverify,
  diagnoseSiteverify,
  TURNSTILE_ACTIONS,
} from '../../src/index.js';

const COD_EXPECTED: ChallengeExpectation = { hostname: 'challenge.localhost', action: TURNSTILE_ACTIONS.codSubmit };
const STORE_EXPECTED: ChallengeExpectation = { ...COD_EXPECTED, cdata: 'A' };

function successFor(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { success: true, hostname: 'challenge.localhost', action: TURNSTILE_ACTIONS.codSubmit, ...overrides };
}

describe('classifySiteverify', () => {
  it('passes a matching success', () => {
    // Act
    const outcome = classifySiteverify(200, successFor(), COD_EXPECTED);

    // Assert
    expect(outcome).toBe('passed');
  });

  it('fails a success with a foreign hostname', () => {
    // Act
    const outcome = classifySiteverify(200, successFor({ hostname: 'evil.example' }), COD_EXPECTED);

    // Assert
    expect(outcome).toBe('failed');
  });

  it('fails a success with another action', () => {
    // Act
    const outcome = classifySiteverify(200, successFor({ action: TURNSTILE_ACTIONS.signup }), COD_EXPECTED);

    // Assert
    expect(outcome).toBe('failed');
  });

  it.each([
    ['without a hostname', { hostname: undefined }],
    ['without an action', { action: undefined }],
    ['with a non-string hostname', { hostname: 42 }],
  ])('fails a success %s', (_name, overrides) => {
    // Act
    const outcome = classifySiteverify(200, successFor(overrides), COD_EXPECTED);

    // Assert
    expect(outcome).toBe('failed');
  });

  it('fails a token issued for store B on store A', () => {
    // Act
    const foreign = classifySiteverify(200, successFor({ cdata: 'B' }), STORE_EXPECTED);
    const missing = classifySiteverify(200, successFor(), STORE_EXPECTED);
    const own = classifySiteverify(200, successFor({ cdata: 'A' }), STORE_EXPECTED);

    // Assert
    expect([foreign, missing, own]).toEqual(['failed', 'failed', 'passed']);
  });

  it('ignores the answer cdata when none is expected', () => {
    // Act
    const outcome = classifySiteverify(200, successFor({ cdata: 'anything' }), COD_EXPECTED);

    // Assert
    expect(outcome).toBe('passed');
  });

  it.each([
    ['a refused token', 200, { success: false, 'error-codes': ['timeout-or-duplicate'] }],
    ['a 400 claiming success', 400, successFor()],
    ['a 4xx that is not JSON', 403, undefined],
    ['a success that is not literally true', 200, successFor({ success: 'true' })],
  ])('fails %s', (_name, status, answer) => {
    // Act
    const outcome = classifySiteverify(status, answer, COD_EXPECTED);

    // Assert
    expect(outcome).toBe('failed');
  });

  it.each([
    ['a 503', 503, undefined],
    ['a 500 with JSON', 500, { success: false }],
    ['an unreadable 2xx', 200, undefined],
    ['a 2xx that is not an object', 200, 'ok'],
    ['an internal-error', 200, { success: false, 'error-codes': ['internal-error'] }],
  ])('reports %s as unavailable', (_name, status, answer) => {
    // Act
    const outcome = classifySiteverify(status, answer, COD_EXPECTED);

    // Assert
    expect(outcome).toBe('unavailable');
  });
});

describe('diagnoseSiteverify', () => {
  it.each([
    ['a foreign hostname', successFor({ hostname: 'evil.example' }), 'hostname_mismatch'],
    ['another action', successFor({ action: TURNSTILE_ACTIONS.signup }), 'action_mismatch'],
    ['another store', successFor({ cdata: 'B' }), 'cdata_mismatch'],
    ['a rejected secret', { success: false, 'error-codes': ['invalid-input-secret'] }, 'secret_rejected'],
  ])('names %s', (_name, answer, reason) => {
    // Act
    const verdict = diagnoseSiteverify(200, answer, STORE_EXPECTED);

    // Assert
    expect(verdict).toEqual({ outcome: 'failed', reason });
  });
});

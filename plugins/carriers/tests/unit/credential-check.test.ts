import {
  type CarrierAccountView,
  CarrierAuthError,
  type CarrierCall,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierHttpOf } from '../../application/answer-within';
import { type CredentialCheckResult, CredentialCheck } from '../../application/credential-check';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';
import { NO_HTTP } from '../fixtures/no-http';

const SECRET = 'synthetic-token-0001';
const ACCOUNT: CarrierAccountView = {
  accountId: '9',
  system: FAKE_SYSTEM,
  autoValidate: false,
  credentials: { token: SECRET },
  config: {},
};

function checking(
  timeoutMs = 1000,
  httpOf: CarrierHttpOf = NO_HTTP,
): { check: CredentialCheck; results: CredentialCheckResult[] } {
  const results: CredentialCheckResult[] = [];
  const signals = { credentialsChecked: (result: CredentialCheckResult) => results.push(result) };
  return { check: new CredentialCheck(signals, { timeoutMs, httpOf }), results };
}

describe('CredentialCheck', () => {
  it('passes accepted credentials with the account the adapter needs', async () => {
    // Arrange
    const { check, results } = checking();
    const adapter = new FakeCarrier();

    // Act
    const checked = await check.run(adapter, ACCOUNT);

    // Assert
    expect(checked).toBe(true);
    expect(adapter.checked).toEqual([ACCOUNT]);
    expect(results).toEqual([{ accountId: '9', system: FAKE_SYSTEM, outcome: 'accepted' }]);
  });

  it("gives the adapter the platform's client, bound to the call's own signal (D5122)", async () => {
    // Arrange
    const http = { request: () => Promise.reject(new Error('unused')) };
    const bound: AbortSignal[] = [];
    const { check } = checking(1000, (signal) => {
      bound.push(signal);
      return http;
    });
    const adapter = new FakeCarrier();
    let given: CarrierCall | undefined;
    adapter.onCheck = (_account, call) => {
      given = call;
      return Promise.resolve();
    };

    // Act
    await check.run(adapter, ACCOUNT);

    // Assert
    expect(given?.http).toBe(http);
    expect(bound).toEqual([given?.signal]);
  });

  it('refuses credentials the carrier refuses', async () => {
    // Arrange
    const { check, results } = checking();
    const adapter = new FakeCarrier();
    adapter.onCheck = () => Promise.reject(new CarrierAuthError());

    // Act and assert
    await expect(check.run(adapter, ACCOUNT)).rejects.toBeInstanceOf(CarrierAuthError);
    expect(results).toEqual([{ accountId: '9', system: FAKE_SYSTEM, outcome: 'refused' }]);
  });

  it.each([
    ['is down', new CarrierUnavailableError()],
    ['does not answer', new CarrierNoAnswerError()],
    ['limits requests', new CarrierRateLimitedError(30)],
    ['breaks its adapter', new TypeError(`cannot read ${SECRET}`)],
  ])('lets the save go on when the carrier %s, and reports no message', async (_name, error) => {
    // Arrange
    const { check, results } = checking();
    const adapter = new FakeCarrier();
    adapter.onCheck = () => Promise.reject(error);

    // Act
    const checked = await check.run(adapter, ACCOUNT);

    // Assert
    expect(checked).toBe(false);
    expect(results).toEqual([expect.objectContaining({ outcome: 'unchecked' })]);
    expect(JSON.stringify(results)).not.toContain(SECRET);
  });

  it('gives up on an adapter that hangs and ignores the abort signal, after aborting it', async () => {
    // Arrange
    const { check, results } = checking(20);
    const adapter = new FakeCarrier();
    let aborted: AbortSignal | undefined;
    adapter.onCheck = (_account, { signal }) => {
      aborted = signal;
      return new Promise(() => undefined);
    };

    // Act
    await check.run(adapter, ACCOUNT);

    // Assert
    expect(aborted?.aborted).toBe(true);
    expect(results).toEqual([
      { accountId: '9', system: FAKE_SYSTEM, outcome: 'unchecked', reason: 'carriers.no-answer' },
    ]);
  });
});

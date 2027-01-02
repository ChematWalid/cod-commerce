import {
  type CarrierAccountStatus,
  CarrierAuthError,
  type CarrierCall,
  CarrierInconclusiveError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  CarrierUnavailableError,
  DomainError,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { type CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import { OwnStepError } from '../../application/own-step';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import { CarrierAccountRefusalError, CarrierFieldsError } from '../../domain/errors';
import type {
  CarrierAccountNote,
  CarrierAccountPatch,
  CarrierAccountRecord,
} from '../../domain/ports/account-store.port';
import { ANSWERS_AGAIN, type Silence } from '../../domain/silence';
import { ANSWERING_HTTP, askingTheCarrier } from '../fixtures/answering-http';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';
import { SCOPE } from './accounts-world';

const SECRET = 'synthetic-token-0001';

class CircuitOpen extends DomainError {
  readonly code = 'jobs.circuit-open';
}

interface World {
  active: boolean;
  status: CarrierAccountStatus;
  /** What the row holds when the refusal is written; the call began with version 3. */
  savedVersion: number;
  reveal: () => Promise<void>;
  tokens: number;
  breakerOpen: boolean;
  silence: Silence;
}

/** {@link CarrierCalls} over in-memory ports, with a log of what each one was asked. */
function callsOf(given: Partial<World> = {}, usesNetwork = true, timeoutMs = 1_000) {
  const world: World = {
    active: true,
    status: 'active',
    savedVersion: 3,
    reveal: () => Promise.resolve(),
    tokens: 5,
    breakerOpen: false,
    silence: ANSWERS_AGAIN,
    ...given,
  };
  const asked: string[] = [];
  const outages: unknown[] = [];
  const neutral: unknown[] = [];
  const patches: CarrierAccountPatch[] = [];
  const notes: CarrierAccountNote[] = [];
  const faults: unknown[] = [];
  const reported: string[] = [];
  const adapter = new FakeCarrier({ capabilities: { usesNetwork } });
  const adapters = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
  adapters.register(adapter);
  const { status } = world;
  const account = {
    accountId: '9',
    system: FAKE_SYSTEM,
    autoValidate: false,
    config: {},
    credentialsVersion: 3,
    silence: world.silence,
  };
  const calls = new CarrierCalls({
    adapters,
    businesses: { isActive: () => Promise.resolve(world.active) },
    accounts: {
      forCall: async (_scope, id) => {
        asked.push('forCall');
        await world.reveal();
        return id === '9' ? { ...account, status, credentials: { token: SECRET } } : null;
      },
    },
    store: {
      lock: () =>
        Promise.resolve({ status, credentialsVersion: world.savedVersion } as unknown as CarrierAccountRecord),
      update: (_scope, _id, patch) => Promise.resolve(void patches.push(patch)),
      note: (_scope, _id, note) => (notes.push(note), Promise.resolve(true)),
    },
    transactions: { run: (scope, work) => work(scope) },
    limiter: {
      consumeRule: (rule, key) => {
        asked.push(`token ${key} ${JSON.stringify(rule)}`);
        world.tokens -= 1;
        return Promise.resolve({ allowed: world.tokens >= 0, retryAfterSeconds: 1 });
      },
    },
    breaker: {
      withCircuitBreaker: async ({ provider, accountId }, work, isNeutral = () => false) => {
        asked.push(`breaker ${provider} ${accountId}`);
        if (world.breakerOpen) throw new CircuitOpen('open');
        return work().catch((error: unknown) => {
          (isNeutral(error) ? neutral : outages).push(error);
          throw error;
        });
      },
    },
    signals: {
      callFaulted: (fault) => faults.push(fault),
      calling: async (_system, work) => {
        const answer = await work();
        reported.push(`called ${answer.ok ? 'ok' : answer.failure.kind}`);
        return answer;
      },
      breakerOpen: (ref) => reported.push(`breakerOpen ${ref.accountId}`),
      authFailed: (ref) => reported.push(`authFailed ${ref.accountId}`),
    },
    settings: { timeoutMs, httpOf: ANSWERING_HTTP },
    now: () => new Date(),
  });
  return { calls, adapter, asked, outages, neutral, patches, notes, faults, reported };
}

const failure = (kind: CarrierCallFailure['kind'], more: object = {}) => ({ ok: false, failure: { kind, ...more } });

describe('CarrierCalls', () => {
  it('gives the work the adapter, the account and the call, and answers its value', async () => {
    const { calls, adapter, asked } = callsOf();
    const given: unknown[] = [];

    const result = await calls.call(SCOPE, '9', (...args) => {
      given.push(...args);
      return Promise.resolve('T-1');
    });

    expect(result).toEqual({ ok: true, value: 'T-1' });
    expect(given[0]).toBe(adapter);
    expect(given[1]).toMatchObject({ accountId: '9', credentials: { token: SECRET } });
    expect((given[2] as CarrierCall).signal.aborted).toBe(false);
    expect(asked).toEqual([
      'forCall',
      'token carrier:9 {"capacity":5,"windowSeconds":1,"outage":"open"}',
      `breaker ${FAKE_SYSTEM} 9`,
    ]);
  });

  it.each<[string, Partial<World>, string, object]>([
    ['the business is suspended', { active: false }, '9', failure('business_suspended')],
    ['the business has no such account', {}, '10', failure('account_missing')],
    ['the carrier refused these credentials before', { status: 'auth_failed' }, '9', failure('auth')],
    [
      'a credential can no longer be decrypted',
      { reveal: () => Promise.reject(new CarrierFieldsError([{ field: 'token', problem: 'required' }])) },
      '9',
      failure('credentials_unreadable'),
    ],
    [
      'the account is being saved',
      { reveal: () => Promise.reject(new CarrierAccountRefusalError('carriers.account-changed')) },
      '9',
      failure('account_changed'),
    ],
    ['the bucket is empty', { tokens: 0 }, '9', failure('bucket_empty', { retryAfterSeconds: 1 })],
    ['the breaker is open', { breakerOpen: true }, '9', failure('breaker_open')],
  ])('makes no call when %s', async (_name, world, accountId, expected) => {
    const { calls, patches } = callsOf(world);
    let called = false;

    const result = await calls.call(SCOPE, accountId, () => {
      called = true;
      return Promise.resolve();
    });

    expect(result).toEqual(expected);
    expect(called).toBe(false);
    expect(patches).toEqual([]);
  });

  it('reveals no credential for a suspended business, and probes no breaker with an empty bucket', async () => {
    const suspended = callsOf({ active: false });
    const limited = callsOf({ tokens: 0 });

    await suspended.calls.call(SCOPE, '9', () => Promise.resolve());
    await limited.calls.call(SCOPE, '9', () => Promise.resolve());

    expect(suspended.asked).toEqual([]);
    expect(limited.asked.join()).not.toContain('breaker');
  });

  it.each([
    [new CarrierAuthError(), failure('auth')],
    [new CarrierRateLimitedError(12), failure('rate_limited', { retryAfterSeconds: 12 })],
    [new CarrierRateLimitedError(null), failure('rate_limited', { retryAfterSeconds: 30 })],
  ])('answers %s without counting an outage (M4)', async (error, expected) => {
    const { calls, outages } = callsOf();

    const result = await calls.call(SCOPE, '9', () => Promise.reject(error));

    expect(result).toEqual(expected);
    expect(outages).toEqual([]);
  });

  it.each([
    [12, 12],
    [86_400, 300],
  ])('takes a request put off for %s s before it was sent for an empty bucket of %s s', async (asked, waited) => {
    const { calls, outages, neutral, reported } = callsOf();

    const result = await calls.call(SCOPE, '9', () =>
      Promise.reject(new CarrierRateLimitedError(asked, { notSent: true })),
    );

    // Assert: it says nothing about the carrier, so a breaker's probe is not used up either
    expect(result).toEqual(failure('bucket_empty', { retryAfterSeconds: waited }));
    expect(reported).toEqual(['called bucket_empty']);
    expect({ outages, neutral: neutral.length }).toEqual({ outages: [], neutral: 1 });
  });

  it.each([
    [new CarrierUnavailableError(), failure('unavailable'), 1, 0],
    [new CarrierNoAnswerError(), failure('no_answer'), 1, 0],
    [new CarrierUnavailableError({ notSent: true }), failure('unavailable', { notSent: true }), 1, 0],
    // The carrier did answer, only the answer proves nothing; an adapter that broke on it had sent the request.
    [new CarrierInconclusiveError(), failure('no_answer'), 0, 0],
    [new TypeError(`cannot read ${SECRET}`), failure('no_answer'), 1, 1],
  ])('ends %s as a failure, %j, with %i outage', async (error, expected, missed, faulted) => {
    const { calls, outages, faults } = callsOf();

    const result = await calls.call(SCOPE, '9', () => Promise.reject(error));

    expect(result).toEqual(expected);
    expect(outages).toHaveLength(missed);
    expect(faults).toEqual(faulted === 0 ? [] : [{ accountId: '9', system: FAKE_SYSTEM, error: 'TypeError' }]);
    expect(JSON.stringify([result, faults])).not.toContain(SECRET);
  });

  it("throws the caller's own fault through, without counting an outage or a carrier failure", async () => {
    const { calls, outages, faults, reported } = callsOf();
    const databaseAway = new Error('database away');

    const result = calls.call(SCOPE, '9', () => Promise.reject(new OwnStepError(databaseAway)));

    await expect(result).rejects.toBe(databaseAway);
    expect({ outages, faults, reported }).toEqual({ outages: [], faults: [], reported: ['called own_step'] });
  });

  it('gives up on a call that hangs', async () => {
    const { calls, outages } = callsOf({}, true, 20);

    const result = await calls.call(SCOPE, '9', () => new Promise(() => undefined));

    expect(result).toEqual(failure('no_answer'));
    expect(outages).toHaveLength(1);
  });

  it.each([
    ['marks the account refused and says so', 3, [{ status: 'auth_failed' }], ['authFailed 9']],
    ['leaves an account whose credentials were saved since', 4, [], []],
  ])('after an auth failure %s', async (_name, savedVersion, expected, said) => {
    const { calls, patches, reported } = callsOf({ savedVersion });

    await calls.call(SCOPE, '9', () => Promise.reject(new CarrierAuthError()));

    expect(patches).toEqual(expected);
    expect(reported).toEqual(['called auth', ...said]);
  });

  it('reports a call an open breaker refused', async () => {
    const { calls, reported } = callsOf({ breakerOpen: true });

    await calls.call(SCOPE, '9', () => Promise.resolve());

    expect(reported).toEqual(['breakerOpen 9']);
  });

  it('takes only a response of the carrier for the end of its silence (issue 746)', async () => {
    const began = new Date(Date.now() - 20 * 86_400_000);
    const { calls, notes } = callsOf({ silence: { silentSince: began, unansweredAt: began } });

    await calls.call(SCOPE, '9', () => Promise.resolve('worked out without asking'));
    expect(notes).toEqual([]);

    await calls.call(SCOPE, '9', askingTheCarrier);
    expect(notes).toEqual([ANSWERS_AGAIN]);
  });

  it('skips the bucket and the breaker for a carrier with no network', async () => {
    const { calls, asked } = callsOf({ tokens: 0, breakerOpen: true }, false);

    const result = await calls.call(SCOPE, '9', () => Promise.resolve('T-1'));

    expect(result).toEqual({ ok: true, value: 'T-1' });
    expect(asked).toEqual(['forCall']);
  });
});

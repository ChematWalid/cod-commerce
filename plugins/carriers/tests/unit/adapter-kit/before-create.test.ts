import {
  CarrierAnswerTooLargeError,
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  type CarrierAccountView,
  CarrierUnavailableError,
} from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { LOOKUP_MAX_WAIT_MS } from '../../../domain/adapter-kit';
import { beforeCreate } from '../../../infrastructure/adapter-kit/before-create';
import { clientWith, FakeCarrierSite, type Reply } from '../../fixtures/adapter-kit/fake-carrier-site';

const ACCOUNT = {
  accountId: '1',
  system: 'fake',
  autoValidate: false,
  credentials: {},
  config: {},
} as CarrierAccountView;
const TOWNS = { method: 'GET', path: 'towns', operation: 'places', schema: z.array(z.string()) } as const;

/** A client, and the towns read before a create at a carrier that answers `reply`. */
function reading(reply: Reply) {
  const { api, signals } = clientWith({ system: 'fake', baseUrl: 'https://carrier.example.dz', headersOf: () => ({}) });
  const site = new FakeCarrierSite().on('GET /towns', reply);
  return { signals, api, read: () => beforeCreate(api, () => api.ask(ACCOUNT, TOWNS, site.call)) };
}

describe('the reads before a create (issue 716)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives what was read', async () => {
    // Act and assert
    await expect(reading({ json: ['Alger'] }).read()).resolves.toEqual(['Alger']);
  });

  it.each<[string, Reply]>([
    ['a server error', { status: 500 }],
    ['a carrier that cannot be reached', { error: new CarrierUnavailableError() }],
    ['a carrier that stays silent', { error: new CarrierNoAnswerError() }],
  ])('throws %s as not sent', async (_name, reply) => {
    // Arrange
    const { read, signals } = reading(reply);

    // Act
    const error: unknown = await read().catch((thrown: unknown) => thrown);

    // Assert
    expect(error).toBeInstanceOf(CarrierUnavailableError);
    expect(error).toMatchObject({ notSent: true });
    // The call and its breaker count an outage; this counter is for answers that cannot be used.
    expect(signals.seen).toEqual([]);
  });

  it.each([new CarrierAuthError(), new CarrierRateLimitedError(30)])('lets %s through, unreported', async (error) => {
    // Arrange
    const { read, signals } = reading({ error });

    // Act and assert
    await expect(read()).rejects.toBe(error);
    expect(signals.seen).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['a status it does not know', { status: 403 }],
    ['an answer nobody can read', { text: '<html>' }],
    ['an answer too large to read', { error: new CarrierAnswerTooLargeError() }],
    ['a fault of our own', { error: new TypeError('synthetic') }],
  ])('takes %s for no outage, and reports it once', async (_name, reply) => {
    // Arrange
    const { read, signals } = reading(reply);

    // Act and assert
    await expect(read()).resolves.toBeNull();
    expect(signals.seen).toEqual(['places answer_unreadable']);
  });

  it('gives up on a slow read before the call itself runs out of time', async () => {
    // Arrange
    vi.useFakeTimers();
    const { api } = reading({});
    const slow = expect(beforeCreate(api, () => new Promise(() => undefined))).rejects.toMatchObject({ notSent: true });

    // Act
    await vi.advanceTimersByTimeAsync(LOOKUP_MAX_WAIT_MS);

    // Assert
    await slow;
  });
});

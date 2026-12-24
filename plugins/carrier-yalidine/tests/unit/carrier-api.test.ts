import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { listOf } from '../../domain/answers';
import { REFERENCE_TTL_MS } from '../../domain/constants';
import { SYSTEMS } from '../../domain/systems';
import { accountOf, apiWith, FakeYalidine, listed, paceOf, type Reply, TOKEN } from '../fixtures/fake-yalidine';

const ROUTE = 'GET /v1/wilayas/';
const REQUEST = { path: 'wilayas/', schema: listOf(z.object({ id: z.number() })), operation: 'places' } as const;
const ASKED = { ...REQUEST, method: 'GET' } as const;
const KEPT = { ...REQUEST, ttlMs: REFERENCE_TTL_MS };

const UNUSABLE: [string, Reply][] = [
  ['a redirect', { status: 302 }],
  ['400', { status: 400, json: { error: 'x' } }],
  ['403, which only one source calls a bad login', { status: 403 }],
  ['404', { status: 404 }],
  ['an HTML page', { text: '<html></html>' }],
  ['another shape', { json: [] }],
  ['a list that has more', { json: { has_more: true, total_data: 2, data: [{ id: 1 }] } }],
];

describe('CarrierApi.ask, signed in at Yalidine', () => {
  it('sends both login headers and reads the answer', async () => {
    // Arrange
    const carrier = new FakeYalidine().on(ROUTE, listed([{ id: 16 }]));

    // Act
    const { data } = await apiWith().api.ask(accountOf(), ASKED, carrier.call);

    // Assert
    expect(data).toEqual([{ id: 16 }]);
    expect(carrier.asked[0]?.headers).toMatchObject({ 'X-API-ID': 'synthetic-id', 'X-API-TOKEN': TOKEN });
  });

  it.each<[string, Reply, Error]>([
    ['401', { status: 401 }, new CarrierAuthError()],
    ['500', { status: 500 }, new CarrierUnavailableError()],
    ['503', { status: 503 }, new CarrierUnavailableError()],
    ['429 with a delay', { status: 429, headers: { 'retry-after': '12' } }, new CarrierRateLimitedError(12)],
  ])('answers %s with its typed error and no problem', async (_name, reply, expected) => {
    // Arrange
    const { api, signals } = apiWith();

    // Act
    const error: unknown = await api
      .ask(accountOf(), ASKED, new FakeYalidine().on(ROUTE, reply).call)
      .catch((thrown: unknown) => thrown);

    // Assert
    expect(error).toStrictEqual(expected);
    expect(signals.seen).toEqual([]);
  });

  it.each(UNUSABLE)('takes %s for no answer and reports it', async (_name, reply) => {
    // Arrange
    const { api, signals } = apiWith();

    // Act
    const asking = api.ask(accountOf(), ASKED, new FakeYalidine().on(ROUTE, reply).call);

    // Assert
    await expect(asking).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(signals.seen).toEqual(['places answer_unreadable']);
  });
});

describe('the pace of the requests', () => {
  it('waits for its turn on the bucket of the account', async () => {
    // Arrange
    const turns = [
      { allowed: false, retryAfterSeconds: 2 },
      { allowed: true, retryAfterSeconds: 0 },
    ];
    const keys: string[] = [];
    const waited: number[] = [];
    const { api } = apiWith({
      pace: paceOf({
        consumeRule: (_rule, key) => {
          keys.push(key);
          return Promise.resolve(turns.shift() ?? { allowed: true, retryAfterSeconds: 0 });
        },
      }),
      wait: (ms) => {
        waited.push(ms);
        return Promise.resolve();
      },
    });
    const carrier = new FakeYalidine().on(ROUTE, listed([]));

    // Act
    await api.ask(accountOf(), ASKED, carrier.call);

    // Assert
    expect(keys).toEqual(['carrier-request:yalidine:7:8', 'carrier-request:yalidine:7:8']);
    expect(waited).toEqual([2_000]);
    expect(carrier.asked).toHaveLength(1);
  });

  it('puts the call off, with nothing sent, when its turn is too far away', async () => {
    // Arrange
    const { api } = apiWith({
      pace: paceOf({ consumeRule: () => Promise.resolve({ allowed: false, retryAfterSeconds: 2 }) }),
      wait: () => Promise.resolve(),
    });
    const carrier = new FakeYalidine().on(ROUTE, listed([]));

    // Act
    const asking = api.ask(accountOf(), ASKED, carrier.call);

    // Assert
    await expect(asking).rejects.toMatchObject({ retryAfterSeconds: 2, notSent: true });
    expect(carrier.asked).toEqual([]);
  });

  it('says nothing was sent when the call ends while it waits for its turn', async () => {
    // Arrange: the real wait, which the signal cuts short
    const { api } = apiWith({
      pace: paceOf({ consumeRule: () => Promise.resolve({ allowed: false, retryAfterSeconds: 2 }) }),
    });
    const carrier = new FakeYalidine().on(ROUTE, listed([]));

    // Act
    const asking = api.ask(accountOf(), ASKED, { ...carrier.call, signal: AbortSignal.abort() });

    // Assert
    await expect(asking).rejects.toMatchObject({ code: 'carriers.rate-limited', retryAfterSeconds: 2, notSent: true });
    expect(carrier.asked).toEqual([]);
  });
});

describe('the hourly and daily limits', () => {
  it('spends a longer limit only once the shorter one gave the turn, and puts the call off when it is used up', async () => {
    // Arrange
    const keys: string[] = [];
    const pace = paceOf({
      consumeRule: ({ windowSeconds }, key) => {
        keys.push(key);
        return Promise.resolve({ allowed: windowSeconds !== 3_600, retryAfterSeconds: 8 });
      },
    });
    const requestRates = [
      { capacity: 5, windowSeconds: 8 },
      { capacity: 500, windowSeconds: 3_600 },
      { capacity: 5_000, windowSeconds: 86_400 },
    ];
    const carrier = new FakeYalidine().on(ROUTE, listed([]));

    // Act
    const asking = apiWith({ pace, requestRates }).api.ask(accountOf(), ASKED, carrier.call);

    // Assert
    await expect(asking).rejects.toMatchObject({ retryAfterSeconds: 8, notSent: true });
    expect(keys).toEqual(['carrier-request:yalidine:7:8', 'carrier-request:yalidine:7:3600']);
    expect(carrier.asked).toEqual([]);
  });

  it.each([
    [60, 50],
    [3_600, 1_000],
    [86_400, 10_000],
  ])('never lets through more in any %i s than the carrier allows (%i)', (seconds, allowed) => {
    // Arrange: a token bucket gives its capacity at once, then its refill
    const most = SYSTEMS['yalidine']?.requestRates.map(
      ({ capacity, windowSeconds }) => capacity + (capacity / windowSeconds) * seconds,
    );

    // Assert
    expect(Math.min(...(most ?? []))).toBeLessThanOrEqual(allowed);
  });
});

describe('after "too many requests"', () => {
  const limitedBy = (retryAfter?: string): Reply => ({
    status: 429,
    ...(retryAfter === undefined ? {} : { headers: { 'retry-after': retryAfter } }),
  });

  it('sends nothing more for the account, and still serves the others', async () => {
    // Arrange
    const { api } = apiWith();
    const carrier = new FakeYalidine().on(ROUTE, limitedBy('120'));
    await expect(api.ask(accountOf(), ASKED, carrier.call)).rejects.toMatchObject({
      retryAfterSeconds: 120,
      notSent: false,
    });
    carrier.on(ROUTE, listed([]));

    // Act
    const held = api.ask(accountOf(), ASKED, carrier.call);

    // Assert
    await expect(held).rejects.toMatchObject({ retryAfterSeconds: 120, notSent: true });
    expect(carrier.asked).toHaveLength(1);
    await api.ask(accountOf({ accountId: '8' }), ASKED, carrier.call);
    expect(carrier.asked).toHaveLength(2);
  });

  it('holds the login the carrier limited, not another one saved in the same account', async () => {
    // Arrange
    const pace = paceOf();
    const { api } = apiWith({ pace });
    const carrier = new FakeYalidine().on(ROUTE, limitedBy('86400'));
    await expect(api.ask(accountOf(), ASKED, carrier.call)).rejects.toBeInstanceOf(CarrierRateLimitedError);
    carrier.on(ROUTE, listed([]));
    const withLogin = (credentials: Record<string, string>) => api.ask(accountOf({ credentials }), ASKED, carrier.call);

    // Act and assert
    await expect(withLogin({ apiId: 'synthetic-id', apiToken: 'another-token' })).rejects.toBeInstanceOf(
      CarrierRateLimitedError,
    );
    await expect(withLogin({ apiId: 'another-id', apiToken: TOKEN })).resolves.toBeDefined();
    expect([...pace.holds.keys()].join()).not.toContain('synthetic-id');
  });

  it.each([
    ['a date', 'Thu, 01 Jan 1970 00:01:30 GMT', 90],
    ['nothing usable', 'soon', 30],
    ['no header', undefined, 30],
    ['a date gone by', 'Wed, 31 Dec 1969 00:00:00 GMT', 30],
    ['more than a day', '9000000', 86_400],
  ])('waits the right time for %s', async (_name, header, seconds) => {
    // Arrange
    const pace = paceOf();
    const carrier = new FakeYalidine().on(ROUTE, limitedBy(header));

    // Act
    const error: unknown = await apiWith({ pace })
      .api.ask(accountOf(), ASKED, carrier.call)
      .catch((thrown: unknown) => thrown);

    // Assert
    expect(error).toStrictEqual(new CarrierRateLimitedError(seconds));
    expect([...pace.holds.values()]).toEqual([seconds]);
  });

  it('holds nothing when it is only our own pace that puts a call off', async () => {
    // Arrange
    const pace = paceOf({ consumeRule: () => Promise.resolve({ allowed: false, retryAfterSeconds: 60 }) });

    // Act
    const asking = apiWith({ pace }).api.ask(accountOf(), ASKED, new FakeYalidine().call);

    // Assert
    await expect(asking).rejects.toBeInstanceOf(CarrierRateLimitedError);
    expect(pace.holds.size).toBe(0);
  });
});

describe('CarrierApi.remember', () => {
  it('serves an answer from memory until its time is up', async () => {
    // Arrange
    const { api, clock } = apiWith();
    const carrier = new FakeYalidine().on(ROUTE, listed([{ id: 16 }]));
    const read = () => api.remember(accountOf(), KEPT, carrier.call);

    // Act and assert
    expect(await read()).toEqual(await read());
    expect(carrier.asked).toHaveLength(1);
    clock.ms = REFERENCE_TTL_MS;
    await read();
    expect(carrier.asked).toHaveLength(2);
  });

  it("never serves one account's answer to another, nor to a new login of the same one", async () => {
    // Arrange
    const { api } = apiWith();
    const carrier = new FakeYalidine().on(ROUTE, listed([]));

    // Act
    await api.remember(accountOf(), KEPT, carrier.call);
    await api.remember(accountOf({ accountId: '8' }), KEPT, carrier.call);
    await api.remember(accountOf({ credentials: { apiId: 'synthetic-id', apiToken: 'new' } }), KEPT, carrier.call);

    // Assert
    expect(carrier.asked).toHaveLength(3);
  });

  it('keeps no failure', async () => {
    // Arrange
    const { api } = apiWith();
    const carrier = new FakeYalidine().on(ROUTE, { status: 500 });
    await expect(api.remember(accountOf(), KEPT, carrier.call)).rejects.toThrow();

    // Act
    carrier.on(ROUTE, listed([]));
    const { data } = await api.remember(accountOf(), KEPT, carrier.call);

    // Assert
    expect(data).toEqual([]);
  });
});

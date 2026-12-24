import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  accountOf,
  historyOf,
  LABEL,
  ORDER,
  PARCEL,
  type Reply,
  STATUS,
  WILAYAS,
  world,
} from '../fixtures/fake-maystro';

const change = (status: number, hour = '10') => ({
  status,
  created_at: `2026-12-01T${hour}:00:00+01:00`,
  comment: null,
});

describe('validateCredentials', () => {
  it('accepts a login the carrier answers', async () => {
    // Arrange
    const { site, adapter } = world();

    // Act and assert
    await expect(adapter.validateCredentials(accountOf(), site.call)).resolves.toBeUndefined();
  });

  it.each<[number, new () => Error]>([
    [401, CarrierAuthError],
    [403, CarrierNoAnswerError],
    [500, CarrierUnavailableError],
  ])('answers for a %i', async (status, expected) => {
    // Arrange
    const { site, adapter } = world();
    site.on(WILAYAS, { status });

    // Act and assert
    await expect(adapter.validateCredentials(accountOf(), site.call)).rejects.toBeInstanceOf(expected);
  });
});

describe('cancel', () => {
  it.each<[string, Reply, boolean]>([
    ['aborted now', { json: { order_id: ORDER, new_status: 50, old_status: 4 } }, true],
    ['aborted before', { json: { order_id: ORDER, new_status: 50, old_status: 50 } }, true],
    ['left as it was', { json: { order_id: ORDER, new_status: 41, old_status: 41 } }, false],
    ['refused', { status: 400 }, false],
    ['unknown', { status: 404 }, false],
  ])('answers for an order %s', async (_name, reply, expected) => {
    // Arrange
    const { site, adapter } = world();
    site.on(STATUS, reply);

    // Act and assert
    expect(await adapter.cancel(accountOf(), PARCEL, site.call)).toBe(expected);
    expect(site.asked.map(({ body }) => body)).toEqual([{ status: 50, abort_reason: 21 }]);
  });

  it.each<[string, Reply, new (seconds: null) => Error]>([
    ['401', { status: 401 }, CarrierAuthError],
    ['429', { status: 429 }, CarrierRateLimitedError],
    ['500', { status: 500 }, CarrierUnavailableError],
    ['403', { status: 403 }, CarrierNoAnswerError],
    ['silence', { error: new CarrierNoAnswerError() }, CarrierNoAnswerError],
    ['an unreadable body', { json: {} }, CarrierNoAnswerError],
  ])('throws on %s, which says neither yes nor no', async (_name, reply, expected) => {
    // Arrange
    const { site, adapter } = world();
    site.on(STATUS, reply);

    // Act and assert
    await expect(adapter.cancel(accountOf(), PARCEL, site.call)).rejects.toBeInstanceOf(expected);
  });
});

describe('getStatuses', () => {
  const parcelNumbered = (n: number) => ({
    reference: `r${String(n)}`,
    trackingNumber: `t${String(n)}`,
    carrierParcelId: `id-${String(n)}`,
  });
  const parcels = (count: number) => Array.from({ length: count }, (_, index) => parcelNumbered(index));

  it('answers every change of the parcel from the orders host', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(historyOf(ORDER), { json: [change(41, '12'), change(31)] });

    // Act
    const events = await adapter.getStatuses(accountOf(), [PARCEL], site.call);

    // Assert
    expect(events.map(({ trackingNumber, status }) => [trackingNumber, status])).toEqual([
      ['000217543', 'out-for-delivery'],
      ['000217543', 'delivered'],
    ]);
    expect(site.asked[0]?.url.host).toBe('b.maystro-delivery.com');
  });

  it('stops in time, and starts elsewhere the next time, so that none is always left out', async () => {
    // Arrange: each answer takes a second, so one call reads 16 of 100
    const starts = [0, 0.5, 0.95];
    const { site, clock, adapter } = world({ random: () => starts.shift() ?? 0 });
    const all = parcels(100);
    for (const { carrierParcelId } of all) {
      site.on(historyOf(carrierParcelId), () => {
        clock.ms += 1_000;
        return { json: [change(4)] };
      });
    }
    const read = async () =>
      (await adapter.getStatuses(accountOf(), all, site.call)).map(({ trackingNumber }) => trackingNumber);

    // Act
    const [first, middle, last] = [await read(), await read(), await read()];

    // Assert
    expect([first.length, first[0], middle[0], last[0]]).toEqual([16, 't0', 't50', 't95']);
    expect(last).toContain('t3');
  });

  it('leaves out and reports a parcel whose history cannot be read, and reads the others', async () => {
    // Arrange
    const { site, signals, adapter } = world();
    site.on(historyOf('id-0'), { json: [{ status: 'x' }] }).on(historyOf('id-2'), { json: [change(4)] });

    // Act
    const events = await adapter.getStatuses(accountOf(), parcels(3), site.call);

    // Assert
    expect(events.map(({ trackingNumber }) => trackingNumber)).toEqual(['t2']);
    expect(signals.seen).toEqual(['statuses answer_unreadable', 'statuses answer_unreadable']);
  });

  it.each<[string, Reply]>([
    ['429', { status: 429 }],
    ['500', { status: 500 }],
    ['silence', { error: new CarrierNoAnswerError() }],
  ])('keeps what it read before a %s, and throws it when it read nothing', async (_name, reply) => {
    // Arrange
    const { site, adapter } = world();
    site.on(historyOf('id-0'), { json: [change(4)] }).on(historyOf('id-1'), reply);

    // Act and assert
    expect(await adapter.getStatuses(accountOf(), parcels(2), site.call)).toHaveLength(1);
    await expect(adapter.getStatuses(accountOf(), [parcelNumbered(1)], site.call)).rejects.toThrow();
  });

  it('throws a refused login even after reading some, and an unreadable answer when it is the only one', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(historyOf('id-0'), { json: [change(4)] }).on(historyOf('id-1'), { status: 401 });

    // Act and assert
    await expect(adapter.getStatuses(accountOf(), parcels(2), site.call)).rejects.toBeInstanceOf(CarrierAuthError);
    await expect(adapter.getStatuses(accountOf(), [PARCEL], site.call)).rejects.toBeInstanceOf(CarrierNoAnswerError);
  });
});

describe('getLabels', () => {
  it('asks for the one order by its id, never for all of them, and answers the PDF', async () => {
    // Arrange
    const { site, adapter } = world();
    site.on(LABEL, { text: '%PDF-1.4 synthetic' });

    // Act
    const pdf = await adapter.getLabels(accountOf(), [PARCEL], site.call);

    // Assert
    expect(Buffer.from(pdf ?? []).toString()).toBe('%PDF-1.4 synthetic');
    expect(site.asked.map(({ body, headers }) => [body, headers['accept']])).toEqual([
      [{ orders_ids: [ORDER] }, '*/*'],
    ]);
  });

  it.each<[string, Reply]>([
    ['a page', { text: '<html></html>' }],
    ['a refusal', { status: 404, text: '%PDF-' }],
  ])('has no label when the carrier answers %s, and reports it', async (_name, reply) => {
    // Arrange
    const { site, signals, adapter } = world();
    site.on(LABEL, reply);

    // Act and assert
    expect(await adapter.getLabels(accountOf(), [PARCEL], site.call)).toBeNull();
    expect(signals.seen).toEqual(['labels answer_unreadable']);
  });

  it('asks nothing for two parcels at once', async () => {
    // Arrange
    const { site, adapter } = world();

    // Act and assert
    expect(await adapter.getLabels(accountOf(), [PARCEL, PARCEL], site.call)).toBeNull();
    expect(site.asked).toEqual([]);
  });

  it.each<[number, new (seconds: null) => Error]>([
    [401, CarrierAuthError],
    [429, CarrierRateLimitedError],
    [500, CarrierUnavailableError],
  ])('throws on a %i, which a later try can mend', async (status, expected) => {
    // Arrange
    const { site, adapter } = world();
    site.on(LABEL, { status });

    // Act and assert
    await expect(adapter.getLabels(accountOf(), [PARCEL], site.call)).rejects.toBeInstanceOf(expected);
  });
});

import { CarrierAuthError, CarrierNoAnswerError, CarrierRateLimitedError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { POLL_BATCH_SIZE } from '../../domain/constants';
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
  const aborted = (old: number): Reply => ({ json: { order_id: ORDER, new_status: 50, old_status: old } });
  /** An order with these statuses, one an hour, whose cancel answers `reply`. */
  const orderWith = (codes: readonly number[], reply: Reply) => {
    const at = world();
    at.site
      .on(historyOf(ORDER), { json: codes.map((code, index) => change(code, String(index + 10))) })
      .on(STATUS, reply);
    return { ...at, cancel: () => at.adapter.cancel(accountOf(), PARCEL, at.site.call) };
  };

  it.each<[string, readonly number[], Reply, boolean]>([
    ['aborted now', [4], aborted(4), true],
    ['aborted by an earlier try whose answer was lost', [4, 50], aborted(50), true],
    ['left as it was', [4], { json: { order_id: ORDER, new_status: 41, old_status: 41 } }, false],
    ['that left with a driver meanwhile', [4], aborted(31), false],
    ['refused', [4], { status: 400 }, false],
    ['unknown', [4], { status: 404 }, false],
  ])('answers for an order %s', async (_name, codes, reply, expected) => {
    // Arrange
    const { site, cancel } = orderWith(codes, reply);

    // Act and assert
    expect(await cancel()).toBe(expected);
    expect(site.asked.at(-1)?.body).toEqual({ status: 50, abort_reason: 21 });
  });

  it.each([
    ['with a driver', [4, 31]],
    ['coming back after a failed delivery', [4, 31, 50]],
  ])('refuses an order %s, and does not touch it', async (_name, codes) => {
    // Arrange
    const { site, cancel } = orderWith(codes, aborted(50));

    // Act and assert
    expect(await cancel()).toBe(false);
    expect(site.sent('PATCH')).toEqual([]);
  });

  it.each<[string, Reply]>([
    ['is unreadable', { json: {} }],
    ['is not found', { status: 404 }],
    ['does not come', { error: new CarrierNoAnswerError() }],
  ])('throws when the history %s, and does not touch the order', async (_name, history) => {
    // Arrange
    const { site, cancel } = orderWith([4], aborted(4));
    site.on(historyOf(ORDER), history);

    // Act and assert
    await expect(cancel()).rejects.toBeInstanceOf(CarrierNoAnswerError);
    expect(site.sent('PATCH')).toEqual([]);
  });

  it.each<[string, Reply, new (...args: never[]) => Error]>([
    ['401', { status: 401 }, CarrierAuthError],
    ['429', { status: 429 }, CarrierRateLimitedError],
    ['500', { status: 500 }, CarrierUnavailableError],
    ['403', { status: 403 }, CarrierNoAnswerError],
    ['silence', { error: new CarrierNoAnswerError() }, CarrierNoAnswerError],
    ['an unreadable body', { json: {} }, CarrierNoAnswerError],
  ])('throws on %s, which says neither yes nor no', async (_name, reply, expected) => {
    // Arrange
    const { cancel } = orderWith([4], reply);

    // Act and assert
    await expect(cancel()).rejects.toBeInstanceOf(expected);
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

  /** The numbers read of `count` parcels when each answer takes `ms`, and the read starts at `random`. */
  const readOf = async (count: number, ms: number, random = 0) => {
    const { site, clock, adapter } = world({ random: () => random });
    const all = parcels(count);
    for (const { carrierParcelId } of all) {
      site.on(historyOf(carrierParcelId), () => {
        clock.ms += ms;
        return { json: [change(4)] };
      });
    }
    return (await adapter.getStatuses(accountOf(), all, site.call)).map(({ trackingNumber }) => trackingNumber);
  };

  it('reads a whole batch of the poll from a slow carrier', async () => {
    expect(await readOf(POLL_BATCH_SIZE, 1_500)).toHaveLength(POLL_BATCH_SIZE);
  });

  it('stops in time on a longer list, and starts elsewhere the next time', async () => {
    // Act
    const [first, last] = [await readOf(100, 1_000), await readOf(100, 1_000, 0.95)];

    // Assert
    expect([first.length, first[0], last[0]]).toEqual([16, 't0', 't95']);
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

  it.each<[number, new (...args: never[]) => Error]>([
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

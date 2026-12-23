import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventsOf, isSigned, singleEventIdOf, subscriptionTokenOf } from '../../domain/webhook';

const SECRET = 'synthetic-secret';
const bytes = (value: unknown): Buffer => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
const signatureOf = (body: Buffer): string => createHmac('sha256', SECRET).update(body).digest('hex');

const event = (over: object = {}, data: object = {}) => ({
  event_id: 'evt-1',
  occurred_at: '2026-12-23T10:00:00Z',
  data: { tracking: 'yal-1', status: 'Livré', ...data },
  ...over,
});
const update = (...events: unknown[]) => bytes({ type: 'parcel_status_updated', events });
const read = (body: Buffer) => eventsOf(body, '+01:00');

describe('isSigned', () => {
  it('takes only the hex HMAC-SHA-256 of the exact bytes', () => {
    // Arrange
    const body = update(event());
    const good = signatureOf(body);

    // Act and assert
    expect(isSigned(SECRET, body, good)).toBe(true);
    expect(isSigned(SECRET, Buffer.concat([body, bytes(' ')]), good)).toBe(false);
    expect(isSigned('another', body, good)).toBe(false);
    for (const wrong of [undefined, '', good.slice(1), `${good}00`, `${good.slice(0, -1)}é`, 'é'.repeat(32)])
      expect(isSigned(SECRET, body, wrong)).toBe(false);
  });
});

describe('subscriptionTokenOf', () => {
  it('reads the token of a subscription check only', () => {
    expect(subscriptionTokenOf({ subscribe: '1', crc_token: 'tok' })).toBe('tok');
    for (const query of [{}, { crc_token: 'tok' }, { subscribe: '1' }, { subscribe: '0', crc_token: 'tok' }])
      expect(subscriptionTokenOf(query)).toBeNull();
    for (const crc_token of [['tok'], { a: 'tok' }])
      expect(subscriptionTokenOf({ subscribe: '1', crc_token })).toBeNull();
  });
});

describe('eventsOf', () => {
  it('reads a status update', () => {
    expect(read(update(event({}, { reason: ' Client absent ' })))).toEqual({
      isWhole: true,
      events: [
        {
          trackingNumber: 'yal-1',
          status: 'delivered',
          rawStatus: 'Livré',
          occurredAt: '2026-12-23T10:00:00.000Z',
          eventKey: 'evt-1',
          note: 'Client absent',
        },
      ],
    });
  });

  it('keeps an unknown status as it was written, and keys an event without an id by its time and status', () => {
    const [seen] = read(update(event({ event_id: undefined }, { status: 'Nouveau' }))).events;

    expect(seen).toMatchObject({ status: null, rawStatus: 'Nouveau', eventKey: '2026-12-23T10:00:00.000Z|Nouveau' });
  });

  it.each([
    ['2026-12-23 11:00:00', '2026-12-23T10:00:00.000Z'],
    ['2026-12-23T11:00:00+01:00', '2026-12-23T10:00:00.000Z'],
    ['2026-12-23T10:00:00.5Z', '2026-12-23T10:00:00.500Z'],
  ])('reads the time %s, local when it names no offset', (occurred_at, expected) => {
    expect(read(update(event({ occurred_at }))).events[0]?.occurredAt).toBe(expected);
  });

  it('leaves out what it cannot read and says so', () => {
    const { events, isWhole } = read(
      update(event(), event({ occurred_at: '2026-13-45 10:00:00' }), event({ occurred_at: 'today' }), { data: {} }),
    );

    expect([events.length, isWhole]).toEqual([1, false]);
    expect(read(bytes('not json'))).toEqual({ events: [], isWhole: false });
    expect(read(bytes([]))).toEqual({ events: [], isWhole: false });
  });

  it('ignores another kind of webhook', () => {
    expect(read(bytes({ type: 'parcel_created', events: [{}] }))).toEqual({ events: [], isWhole: true });
  });
});

describe('singleEventIdOf', () => {
  it("names a webhook by its event's id only when it brings one event that has one", () => {
    expect(singleEventIdOf(update(event()))).toBe('evt-1');
    expect(singleEventIdOf(update(event({ event_id: 42 })))).toBe('42');
    for (const body of [update(event(), event()), update(event({ event_id: undefined })), update(), bytes('{')])
      expect(singleEventIdOf(body)).toBeNull();
  });
});

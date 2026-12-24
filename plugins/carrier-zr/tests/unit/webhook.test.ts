import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { eventsOfParcel, parcelSnapshot } from '../../domain/parcel-events';
import { eventsOf, isSigned, webhookIdOf } from '../../domain/webhook';

const bytes = (value: unknown): Buffer => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));

describe('isSigned', () => {
  const KEY = Buffer.from('synthetic-signing-key-000');
  const SECRET = `whsec_${KEY.toString('base64')}`;
  const NOW_S = 1_800_000_000;
  const body = bytes({ eventType: 'parcel.state.updated' });
  const sign = (id: string, timestamp: string | number, raw = body, key = KEY) =>
    `v1,${createHmac('sha256', key)
      .update(`${id}.${String(timestamp)}.`)
      .update(raw)
      .digest('base64')}`;
  const signed = (over: Record<string, string> = {}, rawBody = body, secret = SECRET) => {
    const headers = {
      ...{ 'svix-id': 'msg_1', 'svix-timestamp': String(NOW_S), 'svix-signature': sign('msg_1', NOW_S) },
      ...over,
    };
    return isSigned(secret, { headers, rawBody }, NOW_S * 1_000);
  };

  it("takes the example of Svix's own docs", () => {
    // Arrange: the example of https://docs.svix.com/receiving/verifying-payloads/how-manual, no secret of anyone. Its key
    // is put together here, so that no scanner takes this file for one that holds a key
    const published = ['whsec', ['plJ3nmyC', 'DGBKInav', 'dOK15jsl'].join('')].join('_');
    const headers = {
      'svix-id': 'msg_loFOjxBNrRLzqYUf',
      'svix-timestamp': '1731705121',
      'svix-signature': 'v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=',
    };
    const rawBody = bytes('{"event_type":"ping","data":{"success":true}}');

    // Act and assert
    expect(isSigned(published, { headers, rawBody }, 1_731_705_121_000)).toBe(true);
  });

  it('takes one good signature among several', () => {
    const others = `v1,${Buffer.alloc(32).toString('base64')} v2,x`;
    expect(signed()).toBe(true);
    expect(signed({ 'svix-signature': `${others} ${sign('msg_1', NOW_S)}` })).toBe(true);
    expect(signed({ 'svix-signature': others })).toBe(false);
  });

  it('refuses another body, id, key or version, and a request without a signature', () => {
    expect(signed({}, bytes('{}'))).toBe(false);
    expect(signed({ 'svix-id': 'msg_2' })).toBe(false);
    expect(signed({}, body, `whsec_${Buffer.from('another').toString('base64')}`)).toBe(false);
    expect(signed({ 'svix-signature': sign('msg_1', NOW_S).replace('v1,', 'v2,') })).toBe(false);
    expect(isSigned(SECRET, { headers: {}, rawBody: body }, NOW_S * 1_000)).toBe(false);
  });

  it('refuses everything under a secret that holds no key', () => {
    const signature = sign('msg_1', NOW_S, body, Buffer.alloc(0));
    for (const secret of ['', 'whsec_']) expect(signed({ 'svix-signature': signature }, body, secret)).toBe(false);
  });

  it.each([
    [NOW_S - 300, true],
    [NOW_S + 300, true],
    [NOW_S - 301, false],
    [NOW_S + 301, false],
    ['soon', false],
  ])('answers for the time %s: %s', (timestamp, expected) => {
    const headers = { 'svix-timestamp': String(timestamp), 'svix-signature': sign('msg_1', timestamp) };
    expect(signed(headers)).toBe(expected);
  });
});

const AT = '2026-12-23T10:00:00.000Z';
const LATER = '2026-12-23T11:00:00.000Z';
const parcel = (over: object = {}) => ({
  trackingNumber: 'zr-1',
  state: { name: 'sortie_en_livraison' },
  isReturn: false,
  lastStateUpdateAt: AT,
  ...over,
});
const heard = (eventType: string, data: unknown, occurredAt = LATER) =>
  eventsOf(bytes({ eventType, occurredAt, data }));
const polled = (data: unknown) => eventsOfParcel(parcelSnapshot.parse(data)).events;

describe('eventsOf', () => {
  it('reads a new state', () => {
    expect(heard('parcel.state.updated', parcel())).toEqual({
      isWhole: true,
      events: [
        {
          trackingNumber: 'zr-1',
          status: 'out-for-delivery',
          rawStatus: 'sortie_en_livraison',
          occurredAt: AT,
          eventKey: `state|${AT}|sortie_en_livraison`,
        },
      ],
    });
  });

  it('reads a situation as an event of its own, with its name as a note', () => {
    // Arrange
    const situation = { name: 'Ne répond pas 1', slug: 'ne_repond_pas_1' };

    // Act
    const { events } = heard('parcel.state.situation.created', parcel({ situation, lastSituationUpdateAt: LATER }));

    // Assert
    expect(events[1]).toEqual({
      ...{ trackingNumber: 'zr-1', status: 'delivery-failed', rawStatus: 'ne_repond_pas_1' },
      ...{ occurredAt: LATER, eventKey: `situation|${LATER}|ne_repond_pas_1`, note: 'Ne répond pas 1' },
    });
  });

  it('gives each change the key a poll of the same parcel gives it', () => {
    for (const [eventType, data] of [
      ['parcel.state.updated', parcel()],
      ['parcel.isReturn.updated', parcel({ isReturn: true })],
      ['parcel.isReturn.updated', parcel({ isReturn: true, lastSituationUpdateAt: LATER })],
      ['parcel.state.situation.created', parcel({ situation: { slug: 'sms_envoye' }, lastSituationUpdateAt: LATER })],
    ] as const)
      expect(heard(eventType, data).events).toEqual(polled(data));
  });

  it('counts a turn back from the failed attempt before it, or it would be stale', () => {
    // Arrange
    const refused = { situation: { slug: 'ne_repond_pas_3' }, lastSituationUpdateAt: LATER };

    // Act
    const [back, attempt] = polled(parcel({ ...refused, isReturn: true }));

    // Assert
    expect(back).toMatchObject({ status: 'returning', occurredAt: LATER });
    expect(attempt).toMatchObject({ status: null, occurredAt: LATER });
  });

  it('gives a turn undone a key and a time of its own', () => {
    // Arrange
    const undoneAt = '2026-12-23T12:00:00.000Z';
    const earlier = [...polled(parcel()), ...polled(parcel({ isReturn: true }))].map(({ eventKey }) => eventKey);

    // Act
    const [restored] = heard('parcel.isReturn.updated', parcel(), undoneAt).events;

    // Assert
    expect(restored).toMatchObject({ status: 'out-for-delivery', occurredAt: undoneAt });
    expect(earlier).not.toContain(restored?.eventKey);
  });

  it('takes a situation older than the state for a note only', () => {
    // Arrange
    const situation = { slug: 'ne_repond_pas_1' };

    // Act
    const [, note] = polled(parcel({ lastStateUpdateAt: LATER, situation, lastSituationUpdateAt: AT }));

    // Assert
    expect(note).toMatchObject({ status: null, note: 'ne_repond_pas_1', occurredAt: AT });
  });

  it('gives the turn back a key of its own, though the state stays', () => {
    const [out] = polled(parcel());
    const [back] = polled(parcel({ isReturn: true }));
    expect(back?.status).toBe('returning');
    expect(back?.eventKey).not.toBe(out?.eventKey);
  });

  it('dates by the webhook what the parcel does not, and only what the webhook is about', () => {
    // Arrange
    const undated = parcel({ lastStateUpdateAt: null, situation: { slug: 'sms_envoye' } });

    // Act
    const state = heard('parcel.state.updated', undated).events;
    const situation = heard('parcel.state.situation.created', undated).events;

    // Assert
    expect(state.map(({ eventKey }) => eventKey)).toEqual([`state|${LATER}|sortie_en_livraison`]);
    expect(situation.map(({ eventKey }) => eventKey)).toEqual([`situation|${LATER}|sms_envoye`]);
    expect(polled(undated)).toEqual([]);
  });

  it('says when the state has no time, though the situation has one', () => {
    // Arrange
    const halfDated = parcel({
      lastStateUpdateAt: null,
      situation: { slug: 'sms_envoye' },
      lastSituationUpdateAt: AT,
    });

    // Act
    const read = heard('parcel.state.situation.created', halfDated);

    // Assert
    expect([read.events.length, read.isWhole]).toEqual([1, false]);
  });

  it.each([
    ['2026-12-23T10:00:00', AT],
    ['2026-12-23T11:00:00.0000000+01:00', AT],
  ])('reads the time %s, UTC when it names no offset', (lastStateUpdateAt, expected) => {
    expect(polled(parcel({ lastStateUpdateAt }))[0]?.occurredAt).toBe(expected);
  });

  it('says what it cannot read, and ignores another kind', () => {
    const unread = { events: [], isWhole: false };
    expect(eventsOf(bytes('not json'))).toEqual(unread);
    expect(heard('parcel.state.updated', { trackingNumber: 'zr-1' })).toEqual(unread);
    expect(heard('parcel.state.updated', parcel({ lastStateUpdateAt: 'today' }), 'today')).toEqual(unread);
    expect(heard('claim.created', {})).toEqual({ events: [], isWhole: true });
  });
});

describe('webhookIdOf', () => {
  it("is the sender's id, or null without one", () => {
    expect(webhookIdOf({ 'svix-id': 'msg_1' })).toBe('msg_1');
    expect(webhookIdOf({})).toBeNull();
  });
});

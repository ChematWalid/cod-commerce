import { toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import {
  isWithinVisitorRetention,
  VisitorBodyInvalidError,
  type VisitorHit,
  visitorHitOf,
  visitorSessionsOf,
} from '../../domain/visitor';
import { visitorFieldsOf, visitorHitFromFields } from '../../domain/visitor-codec';

const SCOPE = { businessId: toBusinessId('4100000000000000001'), storeId: toStoreId('4200000000000000001') };
const DEVICE = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const AT = new Date('2026-11-29T10:00:00.000Z');
const DAY_MS = 86_400_000;

const later = (ms: number): Date => new Date(AT.getTime() + ms);

describe('visitor hits (D3417)', () => {
  it('keeps a page view in the signed store whatever store or business the body names', () => {
    // Arrange
    const body = { deviceId: DEVICE, path: '/', storeId: '1', businessId: '2', attribution: { utmSource: 'fb' } };

    // Act
    const hit = visitorHitOf('track', SCOPE, body, AT);

    // Assert
    expect(hit).toEqual({
      kind: 'track',
      businessId: SCOPE.businessId,
      storeId: SCOPE.storeId,
      deviceId: DEVICE,
      path: '/',
      referrer: null,
      attribution: { utmSource: 'fb' },
      occurredAt: AT,
    });
  });

  it('reads a device id in lower case, so two case variants are one device', () => {
    // Act
    const hits = (['beacon', 'track'] as const).flatMap((kind) =>
      [DEVICE, DEVICE.toUpperCase()].map((deviceId) => visitorHitOf(kind, SCOPE, { deviceId, path: '/' }, AT)),
    );

    // Assert
    expect(hits.map((hit) => hit.deviceId)).toEqual([DEVICE, DEVICE, DEVICE, DEVICE]);
    expect(visitorSessionsOf(hits)).toHaveLength(1);
  });

  it('lower-cases a device id already in the stream in upper case', () => {
    // Arrange
    const fields = visitorFieldsOf({ ...visitorHitOf('track', SCOPE, { deviceId: DEVICE, path: '/' }, AT) });
    fields[fields.indexOf('d') + 1] = DEVICE.toUpperCase();

    // Act
    const hit = visitorHitFromFields(fields);

    // Assert
    expect(hit?.deviceId).toBe(DEVICE);
  });

  it('keeps no attribution for a page view whose attribution is empty or not an object', () => {
    // Act
    const hits = [{}, 'utm'].map((attribution) =>
      visitorHitOf('track', SCOPE, { deviceId: DEVICE, path: '/', attribution }, AT),
    );

    // Assert
    expect(hits.map((hit) => hit.attribution)).toEqual([null, null]);
  });

  it('refuses a beacon without a device id or a path', () => {
    // Act
    const refusals = [{ path: '/' }, { deviceId: DEVICE }, { deviceId: 'not-a-uuid', path: '/' }].map(
      (body) => () => visitorHitOf('beacon', SCOPE, body, AT),
    );

    // Assert
    for (const refusal of refusals) expect(refusal).toThrow(VisitorBodyInvalidError);
  });

  it('travels through the stream fields unchanged', () => {
    // Arrange
    const hit = visitorHitOf(
      'track',
      SCOPE,
      { deviceId: DEVICE, path: '/c/robes', referrer: 'https://ads.example/', attribution: { adId: 'x1' } },
      AT,
    );

    // Act
    const back = visitorHitFromFields(visitorFieldsOf(hit));

    // Assert
    expect(back).toEqual(hit);
  });

  it('reads back no hit from fields another writer left malformed', () => {
    // Arrange
    const good = visitorFieldsOf(visitorHitOf('beacon', SCOPE, { deviceId: DEVICE, path: '/' }, AT));
    const withField = (name: string, value: string): string[] => {
      const fields = [...good];
      fields[fields.indexOf(name) + 1] = value;
      return fields;
    };

    // Act
    const hits = [withField('k', 'click'), withField('s', 'abc'), withField('t', 'soon'), ['k']].map((fields) =>
      visitorHitFromFields(fields),
    );

    // Assert
    expect(hits).toEqual([null, null, null, null]);
  });

  it('writes a hit of the retention window and drops one older than its partitions', () => {
    // Arrange
    const hit = visitorHitOf('beacon', SCOPE, { deviceId: DEVICE, path: '/' }, AT);

    // Act
    const kept = [isWithinVisitorRetention(hit, later(29 * DAY_MS)), isWithinVisitorRetention(hit, later(31 * DAY_MS))];

    // Assert
    expect(kept).toEqual([true, false]);
  });
});

describe('visitor sessions of a batch', () => {
  const aHit = (overrides: Partial<VisitorHit>): VisitorHit => ({
    ...visitorHitOf('beacon', SCOPE, { deviceId: DEVICE, path: '/' }, AT),
    ...overrides,
  });

  it('gives one session per device with its first and last seen and its first path, referrer and attribution', () => {
    // Arrange
    const hits = [
      aHit({ occurredAt: later(2000), path: '/second' }),
      aHit({ kind: 'track', path: '/landing', referrer: 'https://ads.example/', attribution: { utmSource: 'fb' } }),
      aHit({ occurredAt: later(4000), path: '/third' }),
      aHit({ deviceId: '00000000-0000-4000-8000-000000000002' }),
    ];

    // Act
    const sessions = visitorSessionsOf(hits);

    // Assert
    expect(sessions).toHaveLength(2);
    expect(sessions.find((session) => session.deviceId === DEVICE)).toEqual({
      businessId: SCOPE.businessId,
      storeId: SCOPE.storeId,
      deviceId: DEVICE,
      firstSeenAt: AT,
      lastSeenAt: later(4000),
      landingPath: '/landing',
      referrer: 'https://ads.example/',
      attribution: { utmSource: 'fb' },
    });
  });

  it('orders the sessions by business, store and device, so overlapping flushes lock rows in one order', () => {
    // Act
    const sessions = visitorSessionsOf([
      aHit({ deviceId: 'ffffffff-0000-4000-8000-000000000009' }),
      aHit({ storeId: '4200000000000000000' }),
      aHit({}),
    ]);

    // Assert
    expect(sessions.map((session) => `${session.storeId}:${session.deviceId.slice(0, 1)}`)).toEqual([
      '4200000000000000000:7',
      '4200000000000000001:7',
      '4200000000000000001:f',
    ]);
  });

  it('keeps the same device apart in two stores', () => {
    // Act
    const sessions = visitorSessionsOf([aHit({}), aHit({ storeId: '4200000000000000009' })]);

    // Assert
    expect(sessions.map((session) => session.storeId)).toEqual([SCOPE.storeId, '4200000000000000009']);
  });
});

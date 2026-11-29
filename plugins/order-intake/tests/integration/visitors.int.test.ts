import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { failureOf, type StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { VisitorSessionPurgeService } from '../../application/visitor-session-purge.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { CodOrdersKit } from './cod-orders-kit';
import { intakeSuite, sql } from './order-intake-http-kit';
import {
  aBeacon,
  aDevice,
  aTrack,
  beacon,
  flushVisitors,
  LIVE_SNAPSHOT,
  type LiveSnapshotView,
  track,
  uniqueIp,
} from './visitors-kit';

const suite = intakeSuite(985, 'test-visitors', { extra: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const FORBIDDEN = 'FORBIDDEN';
/** No store has this id: snowflakes are far larger. */
const UNKNOWN_STORE_ID = '1';
/** Draining the address bucket takes one call per token. */
const CAP_TIMEOUT_MS = 120_000;
const CAP_BATCH = 50;
const NO_CONTENT = 204;
const DAY_MS = 86_400_000;
const PURGE_BUDGET_MS = 60_000;
/** Snowflake-sized ids for planted rows; none collides with a flushed session's. */
let plantedId = 9_000_000_000_000_000_000n;

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];
/** A's second store: only the snapshot case beacons there, so its live count is exactly what that case sent. */
const liveStore = (): StoreFixture => suite.fixtures.a.stores[1];

/** A's owner, signed in on `store`'s channel. */
async function signedInKit(store: StoreFixture): Promise<CodOrdersKit> {
  const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
  await kit.signIn(suite.fixtures.a.owner, store);
  return kit;
}

const eventsOf = async (deviceId: string): Promise<number> =>
  (
    await sql<{ n: number }>(suite.app, 'SELECT count(*)::int AS n FROM visitor_event WHERE "deviceId" = $1', [
      deviceId,
    ])
  )[0]?.n ?? 0;

/** Plants a session of `store` last seen `daysAgo` days ago; answers its device id. */
async function plantSession(store: StoreFixture, businessId: string, daysAgo: number): Promise<string> {
  const deviceId = aDevice();
  const at = new Date(Date.now() - daysAgo * DAY_MS);
  plantedId += 1n;
  await sql(
    suite.app,
    `INSERT INTO visitor_session ("id", "businessId", "storeId", "deviceId", "firstSeenAt", "lastSeenAt", "landingPath")
     VALUES ($1, $2, $3, $4, $5, $5, '/')`,
    [String(plantedId), businessId, store.id, deviceId, at],
  );
  return deviceId;
}

const sessionsOf = (deviceId: string) =>
  sql<{ businessId: string; storeId: string; landingPath: string; attribution: unknown }>(
    suite.app,
    `SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId", "landingPath", attribution
     FROM visitor_session WHERE "deviceId" = $1 ORDER BY "businessId"`,
    [deviceId],
  );

describe('POST /store/visitors/track and /store/live/beacon (P3.S4b, D3417)', () => {
  it("beacon and track update the live snapshot, and store A never counts B's visitors", async () => {
    // Arrange
    const [first, second] = [aDevice(), aDevice()];
    const answers = [
      await track(suite.app, { store: liveStore(), body: aTrack(first) }),
      await beacon(suite.app, { store: liveStore(), body: aBeacon(first) }),
      await beacon(suite.app, { store: liveStore(), body: aBeacon(second) }),
    ];
    const kit = await signedInKit(liveStore());

    // Act
    const before = await kit.client.query<LiveSnapshotView>(LIVE_SNAPSHOT, { storeId: liveStore().id });
    for (const deviceId of [first, second, aDevice()]) {
      await beacon(suite.app, { store: storeB(), body: aBeacon(deviceId) });
    }
    const after = await kit.client.query<LiveSnapshotView>(LIVE_SNAPSHOT, { storeId: liveStore().id });

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([NO_CONTENT, NO_CONTENT, NO_CONTENT]);
    expect(await answers[0]?.text()).toBe('');
    expect(before.liveSnapshot.visitors).toBe(2);
    expect(after.liveSnapshot.visitors).toBe(2);
  });

  it('refuses a body without a valid device id with 400 visitor.invalid-body', async () => {
    // Act
    const answer = await beacon(suite.app, { store: storeA(), body: { deviceId: 'nope', path: '/' } });

    // Assert
    expect(answer.status).toBe(400);
    expect(await answer.json()).toEqual({ code: 'visitor.invalid-body' });
  });

  it('the seventh beacon from one device in a minute answers 429 with Retry-After', async () => {
    // Arrange
    const deviceId = aDevice();
    const capacity = RATE_LIMIT_POLICIES['storefront-beacon-device'].capacity;
    const allowed: number[] = [];
    for (let n = 0; n < capacity; n += 1) {
      allowed.push((await beacon(suite.app, { store: storeA(), body: aBeacon(deviceId) })).status);
    }

    // Act
    const over = await beacon(suite.app, { store: storeA(), body: aBeacon(deviceId) });

    // Assert
    expect(allowed.every((status) => status === NO_CONTENT)).toBe(true);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it(
    'the IP limit on track answers 429 with Retry-After',
    async () => {
      // Arrange: one address, a new device each call. The bucket refills while the calls run, so they go in parallel
      // batches and the first 429 must come well before twice the capacity.
      const clientIp = uniqueIp();
      const capacity = RATE_LIMIT_POLICIES['storefront-visitor-ip'].capacity;
      const batch = (): Promise<Response[]> =>
        Promise.all(
          Array.from({ length: CAP_BATCH }, () =>
            track(suite.app, { store: storeA(), body: aTrack(aDevice()), clientIp }),
          ),
        );

      // Act
      let sent = 0;
      let over: Response | undefined;
      while (over === undefined && sent < capacity * 2) {
        const answers = await batch();
        sent += answers.length;
        over = answers.find((answer) => answer.status !== NO_CONTENT);
      }

      // Assert
      expect(sent).toBeGreaterThan(capacity);
      expect(over?.status).toBe(429);
      expect(Number(over?.headers.get('retry-after'))).toBeGreaterThan(0);
    },
    CAP_TIMEOUT_MS,
  );
});

describe("liveSnapshot is the merchant's own (D3423)", () => {
  it("A's admin asking liveSnapshot(B's storeId) is refused", async () => {
    // Arrange
    const kit = await signedInKit(storeA());

    // Act
    const foreign = await failureOf(kit.client.query(LIVE_SNAPSHOT, { storeId: storeB().id }));
    const unknown = await failureOf(kit.client.query(LIVE_SNAPSHOT, { storeId: UNKNOWN_STORE_ID }));

    // Assert
    expect(foreign.codes).toEqual([FORBIDDEN]);
    expect(foreign.data).toBeNull();
    expect(unknown.codes).toEqual([FORBIDDEN]);
  });
});

describe('the beacon flush (D3417)', () => {
  it("A's visitor_session rows carry A's business_id, whatever store the body names", async () => {
    // Arrange
    const deviceId = aDevice();
    const smuggled = { storeId: storeB().id, businessId: suite.fixtures.b.businessId };
    await track(suite.app, { store: storeA(), body: aTrack(deviceId, smuggled) });
    await track(suite.app, { store: storeB(), body: aTrack(deviceId, { path: '/b' }) });

    // Act
    await flushVisitors(suite.app);

    // Assert
    const expected = [
      { businessId: suite.fixtures.a.businessId, storeId: storeA().id, landingPath: '/product/kaftan' },
      { businessId: suite.fixtures.b.businessId, storeId: storeB().id, landingPath: '/b' },
    ].sort((left, right) => left.businessId.localeCompare(right.businessId));
    const sessions = await sessionsOf(deviceId);
    expect(sessions).toEqual(expected.map((row) => expect.objectContaining(row) as unknown));
    expect(sessions[0]?.attribution).toEqual({ utmSource: 'facebook', utmCampaign: 'eid' });
  });

  it('flush moves buffered page views into visitor_event once', async () => {
    // Arrange
    const deviceId = aDevice();
    for (let n = 0; n < 3; n += 1) await track(suite.app, { store: storeA(), body: aTrack(deviceId) });

    // Act
    await flushVisitors(suite.app);
    const once = await eventsOf(deviceId);
    await flushVisitors(suite.app);
    const twice = await eventsOf(deviceId);

    // Assert
    expect(once).toBe(3);
    expect(twice).toBe(once);
    const [owner] = await sql<{ businessId: string }>(
      suite.app,
      'SELECT DISTINCT "businessId"::text AS "businessId" FROM visitor_event WHERE "deviceId" = $1',
      [deviceId],
    );
    expect(owner).toEqual({ businessId: suite.fixtures.a.businessId });
  });

  it('keeps beacons out of visitor_event and visitor_session, and one device id in either case one session', async () => {
    // Arrange
    const deviceId = aDevice();
    await beacon(suite.app, { store: storeA(), body: aBeacon(aDevice()) });
    await track(suite.app, { store: storeA(), body: aTrack(deviceId) });
    await track(suite.app, { store: storeA(), body: aTrack(deviceId.toUpperCase()) });

    // Act
    const report = await flushVisitors(suite.app);

    // Assert
    expect(report['dropped']).toBe(0);
    expect(await sessionsOf(deviceId)).toHaveLength(1);
    expect(await eventsOf(deviceId)).toBe(2);
  });
});

describe('the visitor session purge (D3483)', () => {
  it('removes the sessions not seen for 90 days, in every business, and keeps the rest', async () => {
    // Arrange
    const old = [
      await plantSession(storeA(), suite.fixtures.a.businessId, 91),
      await plantSession(storeB(), suite.fixtures.b.businessId, 91),
    ];
    const recent = await plantSession(storeA(), suite.fixtures.a.businessId, 89);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const run = { now: new Date(), deadline: new Date(Date.now() + PURGE_BUDGET_MS), clock: () => new Date() };

    // Act
    const outcome = await suite.app.get(VisitorSessionPurgeService).purge(asOperationContext(ctx), run);

    // Assert
    expect(outcome.deleted).toBeGreaterThanOrEqual(2);
    expect(outcome.unfinished).toBe(0);
    for (const deviceId of old) expect(await sessionsOf(deviceId)).toEqual([]);
    expect(await sessionsOf(recent)).toHaveLength(1);
  });
});

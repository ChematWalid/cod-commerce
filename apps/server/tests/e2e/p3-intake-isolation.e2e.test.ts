import { randomBytes, randomUUID } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import type { PublicOrderAccepted } from '@cod/shared';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptedOf,
  failingTurnstileToken,
  type IntakeBusiness,
  type IntakeWorldPorts,
  placeIn,
  provisionIntakeBusiness,
  quotedDraft,
  siteverifyAnswerOf,
  sqlOf,
  submitTo,
  turnstileTokenFor,
} from '../isolation/intake-world';
import * as intake from '../isolation/intake-admin-queries';
import { storefrontBodyOf, storefrontHeadersOf, storefrontMethodOf } from '../isolation/storefront-run';
import {
  afterE2eInit,
  buildE2eConfig,
  E2E_INITIAL_DATA,
  e2eBullPrefix,
  e2eEnv,
  removeBullKeys,
} from './support/e2e-config';
import { E2E_PORTS } from './support/ports';
import { sendRaw } from './support/signed-request';
import { siteverifyUrlOf, type SiteverifyStub, startSiteverifyStub } from './support/siteverify-stub';

const SUITE = 'p3-intake-isolation';
const PORT = E2E_PORTS.p3IntakeIsolation;
const SITEVERIFY_PORT = E2E_PORTS.p3IntakeSiteverify;
/** Cloudflare's published TEST secret (always passes at Cloudflare); only the local stub ever receives it here. */
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';
const ENV = {
  PLATFORM_DOMAIN: 'localhost',
  TURNSTILE_ENABLED: 'true',
  TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET,
  TURNSTILE_CHALLENGE_URL: 'http://challenge.localhost:3001/',
  TURNSTILE_SITEVERIFY_URL: siteverifyUrlOf(SITEVERIFY_PORT),
};
const PASSWORD = 'synthetic-p3-intake-isolation-password';
const BOOT_TIMEOUT_MS = 300_000;
/** Synthetic mobiles: one both businesses' buyers share, and one per other order. */
const SHARED_PHONE = '0555000101';
const SHARED_PHONE_E164 = '+213555000101';
const otherPhone = (n: number): string => `05550002${String(n).padStart(2, '0')}`;

/**
 * The P3.S4a two-business intake criterion through the full server (Task 16): each business's storefront orders,
 * holds and counts in its own business only. The same phone becomes one guest customer per business; order numbers
 * run per business; every intake row and `order.placed` event carries its business; a hold and orders on B leave A's
 * holds and counters alone; A's `codOrders` and `abandonedCheckouts` never list B's rows and refuse B's store, and A's
 * `liveSnapshot` never counts B's visitors (S4b); a body naming B's store and business places in the signed store; a
 * Turnstile token issued on B's challenge page fails on A.
 */
describe('P3 isolation: a business orders, holds and lists only its own intakes', () => {
  const env = e2eEnv({ env: ENV });
  const { server, adminClient } = createTestEnvironment(buildE2eConfig({}, { suite: SUITE, port: PORT, env: ENV }));
  const key = parseInternalKeys(env.INTERNAL_HMAC_KEYS).find(
    (candidate) => candidate.kid === env.INTERNAL_HMAC_ACTIVE_KID,
  );
  const ports: IntakeWorldPorts = {
    app: () => server.app,
    send: (call) => {
      if (key === undefined) throw new Error('INTERNAL_HMAC_KEYS holds no active signing key');
      return sendRaw({
        port: PORT,
        method: storefrontMethodOf(call),
        path: call.path,
        host: `api.${env.PLATFORM_DOMAIN}`,
        headers: storefrontHeadersOf(key, call),
        body: storefrontBodyOf(call),
      });
    },
  };
  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    sqlOf(server.app)<T>(statement, parameters);
  let stub: SiteverifyStub;
  let a: IntakeBusiness;
  let b: IntakeBusiness;
  const placed = { a: [] as PublicOrderAccepted[], b: [] as PublicOrderAccepted[] };
  let bHold: PublicOrderAccepted;
  /** A's holds and counters right after B's hold and orders, before any later test writes in A. */
  let aAfterB: { holds: number; counters: { status: string; count: number }[] };

  const countersOf = (businessId: string) => sql<{ status: string; count: number }>(intake.COUNTERS_SQL, [businessId]);
  const holdsIn = async (businessId: string): Promise<number> =>
    (await sql<{ n: number }>(intake.HOLDS_SQL, [businessId]))[0]?.n ?? 0;
  const tokenFor = (business: IntakeBusiness): string => turnstileTokenFor(business.storeId);

  beforeAll(async () => {
    stub = await startSiteverifyStub(SITEVERIFY_PORT, siteverifyAnswerOf);
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(intake.UPDATE_GLOBAL_LANGUAGES);
    const suffix = randomBytes(3).toString('hex');
    a = await provisionIntakeBusiness(server.app, { label: 'A', suffix, password: PASSWORD, price: 3_500 });
    b = await provisionIntakeBusiness(server.app, { label: 'B', suffix, password: PASSWORD, price: 4_200 });
    placed.a.push(await placeIn(ports, a, { phone: SHARED_PHONE, turnstileToken: tokenFor(a) }));
    placed.b.push(await placeIn(ports, b, { phone: SHARED_PHONE, turnstileToken: tokenFor(b) }));
    placed.b.push(await placeIn(ports, b, { phone: otherPhone(1), turnstileToken: tokenFor(b) }));
    bHold = await placeIn(ports, b, { phone: otherPhone(2), turnstileToken: failingTurnstileToken() });
    aAfterB = { holds: await holdsIn(a.businessId), counters: await countersOf(a.businessId) };
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
    await stub.close();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('gives the same phone one guest customer per business, each with an email scoped to its business', async () => {
    // Act
    const customers = await sql<{ customerId: string; email: string; phone: string }>(
      `SELECT c.id::text AS "customerId", c."emailAddress" AS email, c."phoneNumber" AS phone
       FROM cod_order co JOIN "order" o ON o.id = co."orderId" JOIN customer c ON c.id = o."customerId"
       WHERE co.id = ANY($1::bigint[]) ORDER BY co."businessId" = $2 DESC`,
      [[placed.a[0]?.id, placed.b[0]?.id], a.businessId],
    );

    // Assert
    expect(customers).toHaveLength(2);
    expect(new Set(customers.map((customer) => customer.customerId)).size).toBe(2);
    expect(customers.map((customer) => customer.phone)).toEqual([SHARED_PHONE_E164, SHARED_PHONE_E164]);
    expect(customers[0]?.email).toContain(`.${a.businessId}@`);
    expect(customers[1]?.email).toContain(`.${b.businessId}@`);
  });

  it('numbers each business from its own counter', () => {
    // Assert
    expect(placed.a.map((order) => order.track)).toEqual(['#00000001']);
    expect(placed.b.map((order) => order.track)).toEqual(['#00000001', '#00000002']);
    expect(bHold.track).toBeNull();
  });

  it('writes every cod_order, cod_order_item and order.placed row under its own business', async () => {
    // Arrange
    const ids = [...placed.a, ...placed.b].map((order) => order.id);
    const owner = new Map<string, string>([
      ...placed.a.map((order): [string, string] => [order.id, a.businessId]),
      ...placed.b.map((order): [string, string] => [order.id, b.businessId]),
    ]);

    // Act
    const orders = await sql<{ id: string; businessId: string; storeId: string }>(
      'SELECT id::text, "businessId"::text AS "businessId", "storeId"::text AS "storeId" FROM cod_order WHERE id = ANY($1::bigint[])',
      [ids],
    );
    const items = await sql<{ id: string; businessId: string }>(
      'SELECT "codOrderId"::text AS id, "businessId"::text AS "businessId" FROM cod_order_item WHERE "codOrderId" = ANY($1::bigint[])',
      [ids],
    );
    const events = await sql<{ id: string; businessId: string }>(
      `SELECT "aggregateId"::text AS id, "businessId"::text AS "businessId" FROM outbox_event
       WHERE topic = 'order.placed' AND "aggregateId" = ANY($1::bigint[])`,
      [ids],
    );

    // Assert
    for (const rows of [orders, items, events]) {
      expect(rows).toHaveLength(ids.length);
      expect(rows.filter((row) => owner.get(row.id) !== row.businessId)).toEqual([]);
    }
    const storeOf = (businessId: string): string => (businessId === a.businessId ? a.storeId : b.storeId);
    expect(orders.filter((row) => row.storeId !== storeOf(row.businessId))).toEqual([]);
  });

  it("holds an uncounted product's units at the order's own store location, its level staying at zero (D6103)", async () => {
    const holds = await intake.uncountedHoldsOf(sql, [...placed.a, ...placed.b]);
    expect(holds).toEqual({ ordersHeld: 3, heldElsewhere: 0, levelsMoved: 0 });
  });

  it("keeps B's hold and orders out of A's holds and counters", async () => {
    // Act
    const bHolds = await sql<{ businessId: string; storeId: string; reasons: string[] }>(
      'SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId", reasons FROM intake_hold WHERE id = $1',
      [bHold.id],
    );

    // Assert
    expect(bHolds).toEqual([{ businessId: b.businessId, storeId: b.storeId, reasons: ['TURNSTILE_FAILED'] }]);
    expect(aAfterB).toEqual({ holds: 0, counters: [{ status: 'Pending', count: 1 }] });
    expect(await countersOf(b.businessId)).toEqual([{ status: 'Pending', count: 2 }]);
  });

  it("lists only A's orders in A's codOrders, and refuses B's store", async () => {
    // Arrange
    await adminClient.asUserWithCredentials(a.ownerEmail, PASSWORD);
    adminClient.setChannelToken(a.channelToken);

    // Act
    const own = await adminClient.query<intake.CodOrdersAnswer>(intake.COD_ORDERS, { storeId: a.storeId });
    const every = await adminClient.query<intake.CodOrdersAnswer>(intake.COD_ORDERS, {});
    const foreign = await intake.errorCodesOf(adminClient.query(intake.COD_ORDERS, { storeId: b.storeId }));

    // Assert
    const bIds = placed.b.map((order) => order.id);
    expect(own.codOrders.items.map((item) => [item.id, item.status])).toEqual([[placed.a[0]?.id, 'Pending']]);
    expect(every.codOrders.items.filter((item) => bIds.includes(item.id) || item.storeId === b.storeId)).toEqual([]);
    expect(foreign).toEqual(['FORBIDDEN']);
  });

  it("lists only A's abandoned checkouts in A's abandonedCheckouts, and refuses B's store (D3468)", async () => {
    // Arrange
    await intake.abandonedOf(ports, a, 'Abandoned of A', otherPhone(9));
    await intake.abandonedOf(ports, b, 'Abandoned of B', otherPhone(9));
    await adminClient.asUserWithCredentials(a.ownerEmail, PASSWORD);
    adminClient.setChannelToken(a.channelToken);

    // Act
    const every = await adminClient.query<intake.AbandonedCheckoutsAnswer>(intake.ABANDONED_CHECKOUTS, {});
    const foreign = await intake.errorCodesOf(adminClient.query(intake.ABANDONED_CHECKOUTS, { storeId: b.storeId }));

    // Assert
    const names = every.abandonedCheckouts.items.map((item) => item.customerName);
    expect(names).toContain('Abandoned of A');
    expect(names).not.toContain('Abandoned of B');
    expect(every.abandonedCheckouts.items.filter((item) => item.storeId === b.storeId)).toEqual([]);
    expect(foreign).toEqual(['FORBIDDEN']);
  });

  it("counts A's visitors only in A's liveSnapshot, with or without a store, refuses B's and unknown stores, and flushes each page view under its business (D3423)", async () => {
    // Arrange: one device id on both stores (a page view each), and B's own second device (a beacon).
    const shared = randomUUID();
    const answers = [
      await intake.visitOf(ports, { signedFor: a, route: 'visitorsTrack', bodyNames: a, deviceId: shared }),
      await intake.visitOf(ports, { signedFor: b, route: 'visitorsTrack', bodyNames: a, deviceId: shared }),
      await intake.visitOf(ports, { signedFor: b, route: 'liveBeacon', bodyNames: a }),
    ];
    await adminClient.asUserWithCredentials(a.ownerEmail, PASSWORD);
    adminClient.setChannelToken(a.channelToken);

    // Act
    const own = await adminClient.query<intake.LiveSnapshotAnswer>(intake.LIVE_SNAPSHOT, { storeId: a.storeId });
    const every = await adminClient.query<intake.LiveSnapshotAnswer>(intake.LIVE_SNAPSHOT, {});
    const refused = await Promise.all(
      [b.storeId, '1', String(BigInt(a.storeId) + 7n)].map((storeId) =>
        intake.errorCodesOf(adminClient.query(intake.LIVE_SNAPSHOT, { storeId })),
      ),
    );
    await intake.flushVisits(server.app);

    // Assert
    expect(answers.map((answer) => answer.status)).toEqual([204, 204, 204]);
    expect([own.liveSnapshot.visitors, every.liveSnapshot.visitors]).toEqual([1, 1]);
    expect(refused).toEqual([['FORBIDDEN'], ['FORBIDDEN'], ['FORBIDDEN']]);
    const rows = await sql<{ businessId: string; storeId: string }>(intake.VISITOR_ROWS_SQL, [shared]);
    const storeOf = (businessId: string): string => (businessId === a.businessId ? a.storeId : b.storeId);
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.storeId !== storeOf(row.businessId))).toEqual([]);
    expect(new Set(rows.map((row) => row.businessId))).toEqual(new Set([a.businessId, b.businessId]));
  });

  it("places a submit whose body names B's store and business in the signed store A", async () => {
    // Arrange
    const draft = await quotedDraft(ports, a, {
      phone: otherPhone(3),
      turnstileToken: tokenFor(a),
      extra: { storeId: b.storeId, businessId: b.businessId },
    });

    // Act
    const order = acceptedOf(await submitTo(ports, a.storeId, draft));

    // Assert
    const [row] = await sql<{ businessId: string; storeId: string }>(
      'SELECT "businessId"::text AS "businessId", "storeId"::text AS "storeId" FROM cod_order WHERE id = $1',
      [order.id],
    );
    expect(row).toEqual({ businessId: a.businessId, storeId: a.storeId });
    expect(order.track).toBe('#00000002');
    expect(await countersOf(b.businessId)).toEqual([{ status: 'Pending', count: 2 }]);
  });

  it("holds an order on A whose Turnstile token was issued on B's challenge page", async () => {
    // Arrange
    const draft = await quotedDraft(ports, a, { phone: otherPhone(4), turnstileToken: tokenFor(b) });

    // Act
    const answer = acceptedOf(await submitTo(ports, a.storeId, draft));

    // Assert
    expect(answer.track).toBeNull();
    const holds = await sql<{ businessId: string; reasons: string[] }>(
      'SELECT "businessId"::text AS "businessId", reasons FROM intake_hold WHERE id = $1',
      [answer.id],
    );
    expect(holds).toEqual([{ businessId: a.businessId, reasons: ['TURNSTILE_FAILED'] }]);
    const ordersOfHold = await sql(
      'SELECT co.id FROM cod_order co JOIN intake_hold h ON h."quoteHash" = co."quoteHash" WHERE h.id = $1',
      [answer.id],
    );
    expect(ordersOfHold).toEqual([]);
  });
});

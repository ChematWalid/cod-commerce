import { randomBytes, randomUUID } from 'node:crypto';
import { GeoSeedService } from '@cod/plugin-geo';
import type { SpamLevel } from '@cod/shared';
import { parseInternalKeys } from '@cod/shared/internal-auth';
import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptedOf,
  type IntakeBusiness,
  type IntakeWorldPorts,
  provisionIntakeBusiness,
  quotedDraft,
  sqlOf,
  submitTo,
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

const SUITE = 'p4-spam-gate';
const PORT = E2E_PORTS.p4SpamGate;
const ENV = { PLATFORM_DOMAIN: 'localhost' };
const PASSWORD = 'synthetic-p4-spam-gate-password';
const BOOT_TIMEOUT_MS = 300_000;
/** Synthetic mobiles: a one-digit junk number, a two-digit one (junk only at Strict) and plain ones. */
const JUNK_PHONE = '0555555555';
const JUNK_PHONE_E164 = '+213555555555';
const TWO_DIGIT_PHONE = '0555555566';
const plainPhone = (n: number): string => `05550003${String(n).padStart(2, '0')}`;

/**
 * The P4.S5 spam gate through the full server (D4501, D4504, D4514): the spam plugin's evaluator weighs every
 * storefront submit of a business against that business's lists and its store's level only. Turnstile is off, so no
 * screening hold mixes in.
 */
describe('P4 spam gate: a storefront submit is held, refused or placed by its own business rules', () => {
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
  let a: IntakeBusiness;
  let b: IntakeBusiness;
  let rowSeq = 0n;
  const rowId = (): string => String(7_700_000_000_000_000_000n + BigInt(Date.now()) * 1_000n + (rowSeq += 1n));

  /** Quotes and submits a draft by `name` on `phone` in `business`'s store, from `deviceId` when given. */
  const submitIn = async (
    business: IntakeBusiness,
    spec: { readonly name?: string; readonly phone: string; readonly deviceId?: string },
  ) => {
    const draft = await quotedDraft(ports, business, { phone: spec.phone });
    const client = (draft['orderClient'] ?? {}) as Record<string, unknown>;
    const body = {
      ...draft,
      orderClient: { ...client, name: spec.name ?? 'Amina Buyer' },
      ...(spec.deviceId === undefined ? {} : { deviceId: spec.deviceId }),
    };
    return submitTo(ports, business.storeId, body);
  };
  const ordersIn = async (business: IntakeBusiness): Promise<number> =>
    (
      await sql<{ n: number }>('SELECT count(*)::int AS n FROM cod_order WHERE "businessId" = $1', [
        business.businessId,
      ])
    )[0]?.n ?? 0;
  const holdsIn = async (business: IntakeBusiness): Promise<number> =>
    (await sql<{ n: number }>(intake.HOLDS_SQL, [business.businessId]))[0]?.n ?? 0;
  const atLevel = async (business: IntakeBusiness, level: SpamLevel, work: () => Promise<void>): Promise<void> => {
    await sql(
      `INSERT INTO spam_settings (id, "businessId", "storeId", level, "summaryEnabled", "summaryTime", timezone)
       VALUES ($1, $2, $3, $4, true, '20:00', 'Africa/Algiers')`,
      [rowId(), business.businessId, business.storeId, level],
    );
    try {
      await work();
    } finally {
      await sql('DELETE FROM spam_settings WHERE "businessId" = $1', [business.businessId]);
    }
  };
  const listed = async (table: string, column: string, value: string, business: IntakeBusiness): Promise<void> => {
    await sql(
      `INSERT INTO ${table} (id, "businessId", "storeId", "${column}", "createdAt") VALUES ($1, $2, NULL, $3, now())`,
      [rowId(), business.businessId, value],
    );
  };
  const blocked = (business: IntakeBusiness, kind: 'phone' | 'device', value: string): Promise<unknown> =>
    sql(
      `INSERT INTO spam_block (id, "businessId", "storeId", kind, value, reason, "createdAt")
       VALUES ($1, $2, NULL, $3, $4, 'fake_orders', now())`,
      [rowId(), business.businessId, kind, value],
    );

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
    await afterE2eInit(server);
    await server.app.get(GeoSeedService).converge();
    await adminClient.asSuperAdmin();
    await adminClient.query(intake.UPDATE_GLOBAL_LANGUAGES);
    const suffix = randomBytes(3).toString('hex');
    a = await provisionIntakeBusiness(server.app, { label: 'A', suffix, password: PASSWORD, price: 3_500 });
    b = await provisionIntakeBusiness(server.app, { label: 'B', suffix, password: PASSWORD, price: 4_200 });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('holds a "test" order on a one-digit number with TEST_ORDER and JUNK_PHONE, answering the normal 201', async () => {
    // Act
    const answer = await submitIn(a, { name: 'test', phone: JUNK_PHONE });

    // Assert
    const body = acceptedOf(answer);
    expect(body.track).toBeNull();
    const holds = await sql<{ reasons: string[]; reasonParams: unknown; deviceKey: string; storeId: string }>(
      `SELECT reasons, "reasonParams", device->>'key' AS "deviceKey", "storeId"::text AS "storeId"
       FROM intake_hold WHERE id = $1`,
      [body.id],
    );
    expect(holds).toHaveLength(1);
    expect(holds[0]).toMatchObject({
      reasons: ['TEST_ORDER', 'JUNK_PHONE'],
      reasonParams: { JUNK_PHONE: { distinctDigits: 1 } },
      storeId: a.storeId,
    });
    expect(holds[0]?.deviceKey).toMatch(/^[0-9a-f-]{36}$/u);
    expect(await ordersIn(a)).toBe(0);
  });

  it('consumed no order number with that hold: the next clean order of A is its first', async () => {
    // Act
    const body = acceptedOf(await submitIn(a, { phone: plainPhone(1) }));

    // Assert
    expect(body.track).toBe('#00000001');
    expect(await ordersIn(a)).toBe(1);
  });

  it('at level Off places a "test" order on a junk number (no built-in reason holds, D4514)', async () => {
    await atLevel(a, 'off', async () => {
      // Act
      const body = acceptedOf(await submitIn(a, { name: 'test', phone: JUNK_PHONE }));

      // Assert
      expect(body.track).not.toBeNull();
    });
  });

  it('holds at Strict a two-digit number that Standard places', async () => {
    // Act
    const standard = acceptedOf(await submitIn(a, { phone: TWO_DIGIT_PHONE }));
    let strict = standard;
    await atLevel(a, 'strict', async () => {
      strict = acceptedOf(await submitIn(a, { phone: TWO_DIGIT_PHONE }));
    });

    // Assert
    expect(standard.track).not.toBeNull();
    expect(strict.track).toBeNull();
    const [hold] = await sql<{ reasons: string[]; reasonParams: unknown }>(
      'SELECT reasons, "reasonParams" FROM intake_hold WHERE id = $1',
      [strict.id],
    );
    expect(hold).toEqual({ reasons: ['JUNK_PHONE'], reasonParams: { JUNK_PHONE: { distinctDigits: 2 } } });
  });

  it("never holds A's allow-listed number or trusted device, and B holds the same buyer (isolation)", async () => {
    // Arrange
    const trustedDevice = randomUUID();
    await listed('spam_allowed_phone', 'phoneE164', JUNK_PHONE_E164, a);
    await listed('spam_trusted_device', 'deviceKey', trustedDevice, a);

    // Act
    const allowedInA = acceptedOf(await submitIn(a, { name: 'test', phone: JUNK_PHONE }));
    const trustedInA = acceptedOf(await submitIn(a, { name: 'test', phone: plainPhone(2), deviceId: trustedDevice }));
    const allowedInB = acceptedOf(await submitIn(b, { name: 'test', phone: JUNK_PHONE }));
    const trustedInB = acceptedOf(await submitIn(b, { name: 'test', phone: plainPhone(2), deviceId: trustedDevice }));

    // Assert
    expect([allowedInA.track, trustedInA.track].every((track) => track !== null)).toBe(true);
    expect([allowedInB.track, trustedInB.track]).toEqual([null, null]);
  });

  it("refuses A's blocked number and device with nothing written, and B places them (isolation)", async () => {
    // Arrange
    const blockedDevice = randomUUID();
    const phone = plainPhone(3);
    await blocked(a, 'phone', `+213${phone.slice(1)}`);
    await blocked(a, 'device', blockedDevice);
    const before = { orders: await ordersIn(a), holds: await holdsIn(a) };

    // Act
    const byPhone = await submitIn(a, { phone });
    const byDevice = await submitIn(a, { phone: plainPhone(4), deviceId: blockedDevice });
    const inB = [
      acceptedOf(await submitIn(b, { phone })),
      acceptedOf(await submitIn(b, { phone: plainPhone(4), deviceId: blockedDevice })),
    ];

    // Assert
    expect([byPhone.status, byDevice.status]).toEqual([403, 403]);
    expect({ orders: await ordersIn(a), holds: await holdsIn(a) }).toEqual(before);
    expect(inB.map((body) => body.track === null)).toEqual([false, false]);
  });
});

import { randomUUID } from 'node:crypto';
import { OutboxConsumerRegistry, type OutboxDelivery, OutboxService } from '@cod/plugin-platform-outbox';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type AllowedPhoneView, type SpamPage, toBusinessId, type TrustedDeviceView } from '@cod/shared';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Caller } from '../isolation/http';
import type { IntakeBusiness } from '../isolation/intake-world';
import {
  JUNK_PHONE,
  JUNK_PHONE_E164,
  restAs,
  type SpamBusiness,
  spamSuite,
  storeLimitedMember,
  submitFrom,
} from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const DEFAULTS = { level: 'standard', summaryEnabled: true, summaryTime: '20:00', timezone: 'Africa/Algiers' };
const STRICT = { level: 'strict', summaryEnabled: false, summaryTime: '21:30', timezone: 'Africa/Algiers' };
const TRUSTED_MAX = 50;

/**
 * Spam settings per store and the business-wide never-hold numbers and trusted devices of P4.S5 (Task 10), with the
 * `device.trusted` consumer: every write of a business-wide list needs `orders.spam.manage` on every store, a phone
 * shows masked without `orders.spam.view-phone`, and one business never reads or changes another's rows.
 */
describe('P4 spam settings and lists API', () => {
  const spam = spamSuite('p4-spam-lists-api', E2E_PORTS.p4SpamLists);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let member: Caller;
  /** A REST call as `caller` on `store`; `request` is `'METHOD /path'`. */
  const call = (caller: Caller, store: IntakeBusiness, request: string, body?: unknown) => {
    const [method, path] = request.split(' ') as ['GET' | 'PUT' | 'POST' | 'DELETE', string];
    return restAs(spam, caller, store, { method, path, body });
  };

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    member = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view', 'orders.spam.manage']);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it("saves a store's settings; the other store keeps the defaults; B and a one-store member cannot touch it", async () => {
    // Act
    const saved = await call(a.owner, a.stores[0], `PUT /spam/settings?storeId=${a.stores[1].storeId}`, STRICT);
    const second = await call(a.owner, a.stores[0], `GET /spam/settings?storeId=${a.stores[1].storeId}`);
    const active = await call(a.owner, a.stores[0], 'GET /spam/settings');
    const byB = await call(b.owner, b.stores[0], `GET /spam/settings?storeId=${a.stores[1].storeId}`);
    const byMember = await call(member, a.stores[0], `PUT /spam/settings?storeId=${a.stores[1].storeId}`, DEFAULTS);
    const own = await call(member, a.stores[0], 'PUT /spam/settings', { ...STRICT, summaryTime: '07:05' });
    const invalid = await Promise.all(
      [{ ...STRICT, timezone: 'Mars/Base' }, { ...STRICT, summaryTime: '25:00' }, { level: 'max' }].map((body) =>
        call(a.owner, a.stores[0], 'PUT /spam/settings', body),
      ),
    );

    // Assert
    expect([saved.status, saved.body]).toEqual([200, STRICT]);
    expect(second.body).toEqual(STRICT);
    expect(active.body).toEqual(DEFAULTS);
    expect([byB.status, byMember.status, own.status]).toEqual([403, 403, 200]);
    expect(invalid.map((answer) => answer.status)).toEqual([400, 400, 400]);
  });

  it('keeps a never-hold number business-wide: A places it in every store, B still holds it', async () => {
    // Act
    const added = await call(a.owner, a.stores[0], 'POST /spam/allowed-phones', { phone: '0555 55 55 55' });
    const repeat = await call(a.owner, a.stores[0], 'POST /spam/allowed-phones', { phone: JUNK_PHONE_E164 });
    const byMember = await call(member, a.stores[0], 'POST /spam/allowed-phones', { phone: '0555000411' });
    const inA2 = await submitFrom(spam, a.stores[1], { phone: JUNK_PHONE });
    const inB = await submitFrom(spam, b.stores[0], { phone: JUNK_PHONE });
    const listed = await call(member, a.stores[0], 'GET /spam/allowed-phones');
    const listedB = await call(b.owner, b.stores[0], 'GET /spam/allowed-phones');

    // Assert
    expect(added.body).toMatchObject({ phone: JUNK_PHONE_E164 });
    expect((repeat.body as AllowedPhoneView).id).toBe((added.body as AllowedPhoneView).id);
    expect(byMember.status).toBe(403);
    expect([trackOf(inA2.body) === null, trackOf(inB.body) === null]).toEqual([false, true]);
    expect((listed.body as SpamPage<AllowedPhoneView>).items.map((item) => item.phone)).toEqual(['0555 •• •• 55']);
    expect((listedB.body as SpamPage<AllowedPhoneView>).items).toEqual([]);
  });

  it("removes a never-hold number by id; B's delete of A's id is 404 and changes nothing", async () => {
    // Arrange
    const added = await call(a.owner, a.stores[0], 'POST /spam/allowed-phones', { phone: '0661234567' });
    const { id } = added.body as AllowedPhoneView;

    // Act
    const byB = await call(b.owner, b.stores[0], `DELETE /spam/allowed-phones/${id}`);
    const byMember = await call(member, a.stores[0], `DELETE /spam/allowed-phones/${id}`);
    const removed = await call(a.owner, a.stores[0], `DELETE /spam/allowed-phones/${id}`);
    const again = await call(a.owner, a.stores[0], `DELETE /spam/allowed-phones/${id}`);

    // Assert
    expect([byB.status, byMember.status, removed.status, again.status]).toEqual([404, 403, 204, 404]);
  });

  it('trusts at most 50 devices; B sees none of them; a one-store member cannot add one', async () => {
    // Arrange
    const first = await call(a.owner, a.stores[0], 'POST /spam/trusted-devices', { deviceKey: randomUUID() });
    for (let index = 1; index < TRUSTED_MAX; index += 1) {
      await spam.sql(
        `INSERT INTO spam_trusted_device (id, "businessId", "storeId", "deviceKey", "createdAt")
         VALUES ($1, $2, NULL, $3, now())`,
        [String(8_100_000_000_000_000_000n + BigInt(index)), a.businessId, randomUUID()],
      );
    }

    // Act
    const full = await call(a.owner, a.stores[0], 'POST /spam/trusted-devices', { deviceKey: randomUUID() });
    const byMember = await call(member, a.stores[0], 'POST /spam/trusted-devices', { deviceKey: randomUUID() });
    const listedB = await call(b.owner, b.stores[0], 'GET /spam/trusted-devices');
    const removed = await call(
      a.owner,
      a.stores[0],
      `DELETE /spam/trusted-devices/${(first.body as TrustedDeviceView).id}`,
    );

    // Assert
    expect(first.status).toBe(200);
    expect([full.status, (full.body as { code: string }).code]).toEqual([409, 'spam.trusted-devices-full']);
    expect(byMember.status).toBe(403);
    expect((listedB.body as SpamPage<TrustedDeviceView>).items).toEqual([]);
    expect(removed.status).toBe(204);
  });

  it('lists the block list masked for a member and unbans by id once, with one customer.unbanned', async () => {
    // Arrange
    const device = randomUUID();
    await call(a.owner, a.stores[0], 'POST /spam/held/discard-and-block', { deviceKey: device });
    const [block] = await spam.sql<{ id: string }>('SELECT id::text AS id FROM spam_block WHERE value = $1', [device]);
    const id = block?.id ?? '';

    // Act
    const listed = await call(member, a.stores[0], 'GET /spam/blocks');
    const listedB = await call(b.owner, b.stores[0], 'GET /spam/blocks');
    const byB = await call(b.owner, b.stores[0], `DELETE /spam/blocks/${id}`);
    const byMember = await call(member, a.stores[0], `DELETE /spam/blocks/${id}`);
    const removed = await call(a.owner, a.stores[0], `DELETE /spam/blocks/${id}`);
    const again = await call(a.owner, a.stores[0], `DELETE /spam/blocks/${id}`);

    // Assert
    expect((listed.body as SpamPage<{ value: string }>).items.map((item) => item.value)).toContain(device);
    expect((listedB.body as SpamPage<unknown>).items).toEqual([]);
    expect([byB.status, byMember.status, removed.status, again.status]).toEqual([404, 403, 204, 404]);
    const events = await spam.sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'customer.unbanned' AND "aggregateId" = $1`,
      [id],
    );
    expect(events[0]?.n).toBe(1);
  });

  it('persists a device.trusted event as a trusted device of its business only, once, and parks a malformed one', async () => {
    // Arrange
    const deviceKey = randomUUID();
    const consumer = spam.server.app.get(OutboxConsumerRegistry).get('spam-device-trusted');
    // order-ops' `device.trusted` payload (P4.S1 owns the contract): the trusted order, its store and its device id.
    const store = b.stores[0].storeId;
    const deliver = (deviceId: string) =>
      runDelivery({ codOrderId: store, storeId: store, deviceId }, (delivery, scope) =>
        consumer.handle(delivery, scope),
      );

    // Act
    await deliver(deviceKey);
    await deliver(deviceKey);
    const malformed = deliver('not-a-uuid');

    // Assert
    await expect(malformed).rejects.toThrow();
    const rows = await spam.sql<{ businessId: string }>(
      'SELECT "businessId"::text AS "businessId" FROM spam_trusted_device WHERE "deviceKey" = $1',
      [deviceKey],
    );
    expect(rows).toEqual([{ businessId: b.businessId }]);
  });

  /** Writes a `device.trusted` outbox row of B, then runs `handle` on it in a transaction, as the delivery runner does. */
  async function runDelivery(
    payload: Readonly<Record<string, string>>,
    handle: (delivery: OutboxDelivery, scope: RequestTenantScope) => Promise<void>,
  ): Promise<void> {
    const app = spam.server.app;
    const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
    const businessId = toBusinessId(b.businessId);
    await app.get(TransactionalConnection).withTransaction(ctx, async (txCtx) => {
      const scope = new RequestTenantScope(txCtx, businessId);
      // A malformed payload never passes the outbox's own check, so only a valid one is written first.
      const written =
        payload['deviceId'] !== 'not-a-uuid'
          ? await app.get(OutboxService).add(scope, { topic: 'device.trusted', payload })
          : { id: '1', createdAt: new Date().toISOString() };
      const delivery: OutboxDelivery = {
        outboxId: written.id,
        createdAt: written.createdAt,
        businessId,
        storeId: null,
        topic: 'device.trusted',
        aggregateId: null,
        payload,
        consumer: 'spam-device-trusted',
        idempotencyKey: `${written.id}:spam-device-trusted`,
        attempt: 1,
      };
      await handle(delivery, scope);
    });
  }
});

/** The `track` of a raw 201 submit answer: null for a held submit. */
const trackOf = (body: string): string | null => (JSON.parse(body) as { track: string | null }).track;

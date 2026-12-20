import { randomUUID } from 'node:crypto';
import { type OrderBanView, REQUEST_ERROR_CODES } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Caller } from '../isolation/http';
import { restAs, type SpamBusiness, spamSuite, storeLimitedMember, submitFrom } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const PHONE = '0555000411';
const PHONE_E164 = '+213555000411';

/**
 * `POST /orders/ban` and `/orders/unban` of P4.S5 (Task 11, D4506, D4511): a ban refuses the buyer in every store of
 * the business with nothing written and no number taken, never in another business; it needs `orders.spam.manage` on
 * every store; each change writes its event exactly once, a repeat none.
 */
describe('P4 ban and unban', () => {
  const spam = spamSuite('p4-spam-ban', E2E_PORTS.p4SpamBan);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let member: Caller;
  const post = (caller: Caller, business: SpamBusiness, path: string, body: unknown) =>
    restAs(spam, caller, business.stores[0], { method: 'POST', path, body });
  const footprint = async (business: SpamBusiness) => {
    const [row] = await spam.sql<{ orders: number; holds: number; last: string | null }>(
      `SELECT (SELECT count(*)::int FROM cod_order WHERE "businessId" = $1) AS orders,
              (SELECT count(*)::int FROM intake_hold WHERE "businessId" = $1) AS holds,
              (SELECT last::text FROM business_order_sequence WHERE "businessId" = $1) AS last`,
      [business.businessId],
    );
    return row;
  };
  const eventsOf = async (topic: string, business: SpamBusiness): Promise<number> =>
    (
      await spam.sql<{ n: number }>(
        'SELECT count(*)::int AS n FROM outbox_event WHERE topic = $1 AND "businessId" = $2',
        [topic, business.businessId],
      )
    )[0]?.n ?? 0;

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    member = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view', 'orders.spam.manage']);
    // Each business takes an order first, so a refused submit that took a number would show in the sequence.
    await submitFrom(spam, a.stores[0], { phone: '0661000001' });
    await submitFrom(spam, b.stores[0], { phone: '0661000001' });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it('refuses a ban from a one-store member and a malformed body, writing nothing', async () => {
    // Act
    const byMember = await post(member, a, '/orders/ban', { phone: PHONE, reason: 'fake_orders' });
    const invalid = await Promise.all(
      [
        { phone: PHONE, deviceKey: randomUUID(), reason: 'fake_orders' },
        { reason: 'fake_orders' },
        { phone: PHONE, reason: 'spam' },
        { phone: '12', reason: 'fake_orders' },
      ].map((body) => post(a.owner, a, '/orders/ban', body)),
    );

    // Assert
    expect(byMember.status).toBe(403);
    expect(invalid.map((answer) => answer.status)).toEqual([400, 400, 400, 400]);
    expect(await spam.sql('SELECT id FROM spam_block WHERE "businessId" = $1', [a.businessId])).toEqual([]);
  });

  it('bans a phone once in every store of A: each submit is refused with nothing written; B still takes it', async () => {
    // Arrange
    const before = await footprint(a);

    // Act
    const first = await post(a.owner, a, '/orders/ban', { phone: '0555 000 411', reason: 'fake_orders' });
    const repeat = await post(a.owner, a, '/orders/ban', { phone: PHONE_E164, reason: 'abusive' });
    const inA = [
      await submitFrom(spam, a.stores[0], { phone: PHONE }),
      await submitFrom(spam, a.stores[1], { phone: PHONE }),
    ];
    const inB = await submitFrom(spam, b.stores[0], { phone: PHONE });

    // Assert
    expect([first.status, repeat.status]).toEqual([200, 200]);
    expect(first.body).toMatchObject({
      created: true,
      block: { kind: 'phone', value: PHONE_E164, reason: 'fake_orders' },
    });
    expect((repeat.body as OrderBanView).created).toBe(false);
    expect(inA.map((answer) => answer.status)).toEqual([403, 403]);
    expect(await footprint(a)).toEqual(before);
    expect(inB.status).toBe(201);
    expect(await eventsOf('customer.banned', a)).toBe(1);
    expect(await eventsOf('customer.banned', b)).toBe(0);
  });

  it("bans a device in every store of A; B's unban of A's phone changes nothing", async () => {
    // Arrange
    const device = randomUUID();

    // Act
    const banned = await post(a.owner, a, '/orders/ban', { deviceKey: device, reason: 'abusive' });
    const inA2 = await submitFrom(spam, a.stores[1], { phone: '0661000002', deviceId: device });
    const unbanByB = await post(b.owner, b, '/orders/unban', { phone: PHONE });
    const stillRefused = await submitFrom(spam, a.stores[1], { phone: PHONE });

    // Assert
    expect(banned.status).toBe(200);
    expect(inA2.status).toBe(403);
    expect(unbanByB.body).toEqual({ unbanned: false });
    expect(stillRefused.status).toBe(403);
  });

  it('unbans once: the buyer orders again in A, a repeat lifts nothing, one customer.unbanned', async () => {
    // Act
    const byMember = await post(member, a, '/orders/unban', { phone: PHONE });
    const first = await post(a.owner, a, '/orders/unban', { phone: PHONE });
    const repeat = await post(a.owner, a, '/orders/unban', { phone: PHONE_E164 });
    const placed = await submitFrom(spam, a.stores[0], { phone: PHONE });

    // Assert
    expect(byMember.status).toBe(403);
    expect([first.body, repeat.body]).toEqual([{ unbanned: true }, { unbanned: false }]);
    expect(placed.status).toBe(201);
    expect(await eventsOf('customer.unbanned', a)).toBe(1);
  });

  it('refuses a ban or unban that does not say JSON, so a cross-site form cannot send it (CSRF, D4981)', async () => {
    // Arrange
    const form = (path: string, contentType: string, rawBody?: string) =>
      restAs(spam, a.owner, a.stores[0], { method: 'POST', path, rawBody, headers: { 'content-type': contentType } });

    // Act
    const ban = await form('/orders/ban', 'application/x-www-form-urlencoded', 'phone=0555000499&reason=fake_orders');
    const unban = await form('/orders/unban', 'text/plain', JSON.stringify({ phone: PHONE }));

    // Assert
    expect([ban.status, unban.status]).toEqual([415, 415]);
    expect((ban.body as { code?: unknown }).code).toBe(REQUEST_ERROR_CODES.JSON_REQUIRED);
    expect(await spam.sql("SELECT id FROM spam_block WHERE value = '+213555000499'")).toEqual([]);
  });
});

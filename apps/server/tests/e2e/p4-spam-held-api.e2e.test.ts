import { randomUUID } from 'node:crypto';
import type { HeldDeviceView, HeldOrderView, SpamPage, SpamSummaryView } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Caller } from '../isolation/http';
import { acceptedOf } from '../isolation/intake-world';
import {
  holdIn,
  JUNK_PHONE_E164,
  restAs,
  type SpamBusiness,
  spamSuite,
  storeLimitedMember,
  submitFrom,
} from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const MASKED = '0555 •• •• 55';
const bigOrder = { field: 'quantity', op: 'gte', value: 5 };

/**
 * The held orders API of P4.S5 (Task 9) through the full server: list and By device with the store filter and a
 * masked phone, Not spam, Discard, Discard all, Discard and block device, and the per-store summary. Every route
 * reads and acts on the caller's business and the stores its role covers; another business's hold reads as unknown.
 */
describe('P4 spam held API', () => {
  const spam = spamSuite('p4-spam-held-api', E2E_PORTS.p4SpamHeld);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let member: Caller;
  const held = (caller: Caller, business: SpamBusiness, query = '') =>
    restAs(spam, caller, business.stores[0], { method: 'GET', path: `/spam/held${query}` });
  const post = (caller: Caller, business: SpamBusiness, path: string, body: unknown = {}) =>
    restAs(spam, caller, business.stores[0], { method: 'POST', path, body });
  const idsOf = (body: unknown): string[] => (body as SpamPage<HeldOrderView>).items.map((item) => item.id);
  const holdRow = (id: string) =>
    spam.sql<{ id: string }>('SELECT id::text AS id FROM intake_hold WHERE id = $1', [id]);

  beforeAll(async () => {
    ({ a, b } = await spam.init());
    member = await storeLimitedMember(spam, a, a.stores[0], ['orders.spam.view', 'orders.spam.manage']);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await spam.destroy();
  });

  it("lists A's holds of both stores with the full phone for the owner, never B's, and filters by store", async () => {
    // Arrange
    const inA1 = await holdIn(spam, a.stores[0]);
    const inA2 = await holdIn(spam, a.stores[1]);
    const inB = await holdIn(spam, b.stores[0]);

    // Act
    const every = await held(a.owner, a);
    const second = await held(a.owner, a, `?storeId=${a.stores[1].storeId}`);
    const foreign = await held(a.owner, a, `?storeId=${b.stores[0].storeId}`);

    // Assert
    expect(every.status).toBe(200);
    expect(idsOf(every.body)).toEqual(expect.arrayContaining([inA1, inA2]));
    expect(idsOf(every.body)).not.toContain(inB);
    const [first] = (every.body as SpamPage<HeldOrderView>).items;
    expect(first?.customer.phone).toBe(JUNK_PHONE_E164);
    expect(first?.reasons.map((reason) => reason.code)).toContain('TEST_ORDER');
    expect(idsOf(second.body)).toContain(inA2);
    expect(idsOf(second.body)).not.toContain(inA1);
    expect(foreign.status).toBe(403);
  });

  it('pages newest first and refuses a malformed query with 400', async () => {
    // Act
    const page = await held(a.owner, a, '?limit=1');
    const next = await held(a.owner, a, `?limit=1&after=${String((page.body as SpamPage<HeldOrderView>).nextAfter)}`);
    const refused = await Promise.all(
      ['?limit=abc', '?status=held', '?deviceKey=x', '?limit=500'].map((query) => held(a.owner, a, query)),
    );

    // Assert
    expect(idsOf(page.body)).toHaveLength(1);
    expect(idsOf(next.body)).toHaveLength(1);
    expect(Number(idsOf(next.body)[0])).toBeLessThan(Number(idsOf(page.body)[0]));
    expect(refused.map((answer) => answer.status)).toEqual([400, 400, 400, 400]);
  });

  it('shows a store-limited member only its store, the phone masked, also By device', async () => {
    // Arrange
    const device = randomUUID();
    const inA1 = await holdIn(spam, a.stores[0], device);
    const inA2 = await holdIn(spam, a.stores[1], device);

    // Act
    const listed = await held(member, a);
    const otherStore = await held(member, a, `?storeId=${a.stores[1].storeId}`);
    const devices = await restAs(spam, member, a.stores[0], { method: 'GET', path: '/spam/held/devices' });

    // Assert
    expect(idsOf(listed.body)).toContain(inA1);
    expect(idsOf(listed.body)).not.toContain(inA2);
    expect((listed.body as SpamPage<HeldOrderView>).items.every((item) => item.customer.phone === MASKED)).toBe(true);
    expect(otherStore.status).toBe(403);
    const group = (devices.body as SpamPage<HeldDeviceView>).items.find((item) => item.deviceKey === device);
    expect(group).toMatchObject({ heldCount: 1, latest: { id: inA1, customer: { phone: MASKED } } });
  });

  it('places a held submit on Not spam with its order number; a repeat, B and a limited member get 404', async () => {
    // Arrange
    const hold = await holdIn(spam, a.stores[0]);
    const inA2 = await holdIn(spam, a.stores[1]);

    // Act
    const byB = await post(b.owner, b, `/spam/held/${hold}/release`);
    const byMember = await post(member, a, `/spam/held/${inA2}/release`);
    const released = await post(a.owner, a, `/spam/held/${hold}/release`);
    const again = await post(a.owner, a, `/spam/held/${hold}/release`);
    const malformed = await post(a.owner, a, '/spam/held/abc/release');

    // Assert
    expect([byB.status, byMember.status]).toEqual([404, 404]);
    expect(released.status).toBe(200);
    expect(released.body).toMatchObject({ orderNumber: expect.stringMatching(/^#\d{8}$/u) as unknown });
    const [order] = await spam.sql<{ businessId: string }>(
      'SELECT "businessId"::text AS "businessId" FROM cod_order WHERE id = $1',
      [(released.body as { codOrderId: string }).codOrderId],
    );
    expect(order?.businessId).toBe(a.businessId);
    expect([again.status, malformed.status]).toEqual([404, 404]);
    expect(await holdRow(inA2)).toHaveLength(1);
  });

  it('discards one hold; B and a limited member on another store get 404 and the hold stays', async () => {
    // Arrange
    const hold = await holdIn(spam, a.stores[0]);
    const inA2 = await holdIn(spam, a.stores[1]);

    // Act
    const byB = await post(b.owner, b, `/spam/held/${hold}/discard`);
    const byMember = await post(member, a, `/spam/held/${inA2}/discard`);
    const discarded = await post(a.owner, a, `/spam/held/${hold}/discard`);

    // Assert
    expect([byB.status, byMember.status, discarded.status]).toEqual([404, 404, 200]);
    expect(discarded.body).toEqual({ discarded: 1 });
    expect(await holdRow(hold)).toEqual([]);
    expect(await holdRow(inA2)).toHaveLength(1);
  });

  it("discards all of a filter in the caller's stores only, never B's", async () => {
    // Arrange
    const device = randomUUID();
    const ownA = [await holdIn(spam, a.stores[0], device), await holdIn(spam, a.stores[1], device)];
    const inB = await holdIn(spam, b.stores[0], device);
    const other = await holdIn(spam, a.stores[0]);

    // Act
    const byMember = await post(member, a, '/spam/held/discard', { deviceKey: device });
    const byOwner = await post(a.owner, a, '/spam/held/discard', { deviceKey: device });

    // Assert
    expect([byMember.body, byOwner.body]).toEqual([
      { discarded: 1, more: false },
      { discarded: 1, more: false },
    ]);
    expect(await holdRow(ownA[0] ?? '')).toEqual([]);
    expect(await holdRow(ownA[1] ?? '')).toEqual([]);
    expect(await holdRow(inB)).toHaveLength(1);
    expect(await holdRow(other)).toHaveLength(1);
  });

  it('discards a device and blocks it in every store of A, once; B still takes it; a limited member is refused', async () => {
    // Arrange
    const device = randomUUID();
    await holdIn(spam, a.stores[0], device);
    await holdIn(spam, a.stores[1], device);

    // Act
    const byMember = await post(member, a, '/spam/held/discard-and-block', { deviceKey: device });
    const first = await post(a.owner, a, '/spam/held/discard-and-block', { deviceKey: device });
    const repeat = await post(a.owner, a, '/spam/held/discard-and-block', { deviceKey: device });
    const inA2 = await submitFrom(spam, a.stores[1], { phone: '0555000411', deviceId: device });
    const inB = await submitFrom(spam, b.stores[0], { phone: '0555000411', deviceId: device });

    // Assert
    expect(byMember.status).toBe(403);
    expect([first.body, repeat.body]).toEqual([
      { discarded: 2, more: false, blocked: true },
      { discarded: 0, more: false, blocked: false },
    ]);
    expect([inA2.status, inB.status]).toEqual([403, 201]);
    const events = await spam.sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'customer.banned' AND "businessId" = $1
       AND payload->>'deviceKey' = $2`,
      [a.businessId, device],
    );
    expect(events[0]?.n).toBe(1);
  });

  it("serves the order total, and names a RULE hold's rule while it exists; B never sees A's rule name", async () => {
    // Arrange
    const store = a.stores[0];
    const draft = { name: 'Five or more units', enabled: true, action: 'spam', conditions: [bigOrder] };
    const created = await post(a.owner, a, '/spam/rules', draft);
    const ruleId = (created.body as { id: string }).id;
    const { id: holdId } = acceptedOf(await submitFrom(spam, store, { phone: '0555000511', quantity: 5 }));
    const ruleReason = (body: unknown) =>
      (body as SpamPage<HeldOrderView>).items
        .find((item) => item.id === holdId)
        ?.reasons.find((r) => r.code === 'RULE');

    // Act
    const named = await held(a.owner, a);
    const asB = await held(b.owner, b);
    await restAs(spam, a.owner, store, { method: 'DELETE', path: `/spam/rules/${ruleId}` });
    const deleted = await held(a.owner, a);

    // Assert
    expect(created.status).toBe(201);
    const item = (named.body as SpamPage<HeldOrderView>).items.find(({ id }) => id === holdId);
    expect(item?.total).toBeGreaterThan(0);
    expect(ruleReason(named.body)?.params).toEqual({ ruleId, ruleName: 'Five or more units' });
    expect(JSON.stringify(asB.body)).not.toContain('Five or more units');
    expect(ruleReason(deleted.body)?.params).toEqual({ ruleId });
  });

  it("counts held submits per store of the caller: the owner both of A's stores, the member one, never B's", async () => {
    // Arrange
    await holdIn(spam, a.stores[1]);

    // Act
    const owner = (await restAs(spam, a.owner, a.stores[0], { method: 'GET', path: '/spam/summary' }))
      .body as SpamSummaryView;
    const limited = (await restAs(spam, member, a.stores[0], { method: 'GET', path: '/spam/summary' }))
      .body as SpamSummaryView;

    // Assert
    const aStores = a.stores.map((store) => store.storeId);
    expect(owner.stores.map((row) => row.storeId).sort()).toEqual([...aStores].sort());
    expect(owner.stores.every((row) => row.heldCount > 0)).toBe(true);
    expect(limited.stores.map((row) => row.storeId)).toEqual([a.stores[0].storeId]);
    expect([owner.canBlock, limited.canBlock]).toEqual([true, false]);
  });
});

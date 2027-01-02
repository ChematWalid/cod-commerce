import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { ACTIVITY_ACTIONS, REQUEST_ERROR_CODES, toBusinessId } from '@cod/shared';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUYER_BANS, BUYER_ORDERS } from '../../application/ports/customer-projection.port';
import { ORDER_CANCELS } from '../../application/ports/customers-api.port';
import { BlockCancelRefusedError } from '../../domain/errors';
import { buyerBansFake, cancellerFake } from '../fakes/buyer-bans';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { customersSuite } from './customers-api-kit';

/** The fakes' state, filled once the businesses exist. */
const orders: FakeBuyerOrder[] = [];
const cancelStores: string[] = [];
const bans = buyerBansFake();
const refusal: { code?: string } = {};
const canceller = cancellerFake(() => cancelStores);
canceller.check = () =>
  refusal.code === undefined ? Promise.resolve() : Promise.reject(new BlockCancelRefusedError(refusal.code));
const suite = customersSuite(955, {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  fakes: [
    { provide: BUYER_ORDERS, useValue: buyerOrdersFake(orders) },
    { provide: BUYER_BANS, useValue: bans },
    { provide: ORDER_CANCELS, useValue: canceller },
  ],
});

const PHONE = '+213555123411';
const fieldsOf = (body: unknown): Record<string, unknown> => body as Record<string, unknown>;

/** The block dialog's endpoints (P4.S7 Task 7b): authority, cancel of unshipped orders, standing, two businesses. */
describe('POST /customers/:id/block and /unblock (D4704, D4705)', () => {
  const ids: Record<string, string> = {};
  const orderIds: Record<string, string> = {};

  beforeAll(async () => {
    const { a, b } = suite.fixtures;
    const [s1, s2] = a.stores;
    cancelStores.push(s1.id);
    const pending = aBuyerOrder(a.businessId, s1.id, PHONE);
    const otherStore = aBuyerOrder(a.businessId, s2.id, PHONE, { status: 'Confirmed' });
    const shipped = aBuyerOrder(a.businessId, s1.id, PHONE, { status: 'Shipped' });
    orders.push(pending, otherStore, shipped, aBuyerOrder(b.businessId, b.stores[0].id, PHONE));
    Object.assign(orderIds, { pending: pending.id, otherStore: otherStore.id, shipped: shipped.id });
    ids['a'] = await suite.kit.plant({ business: a, stores: [s1, s2], phone: PHONE });
    ids['b'] = await suite.kit.plant({ business: b, stores: [b.stores[0]], phone: PHONE });
  });

  it('refuses a customers manager without spam ban authority on every store, and a viewer', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const path = `/customers/${ids['a'] ?? ''}/block`;
    const body = { reason: 'abusive', alsoCancelUnshipped: true };
    await suite.kit.signInAsMember(a, ['orders.customers.manage', 'orders.spam.manage'], [a.stores[0]]);
    const oneStore = await suite.kit.rest('POST', path, body);
    await suite.kit.signInAsMember(a, ['orders.customers.view', 'orders.spam.manage', 'orders.spam.view-phone']);

    // Act
    const viewer = await suite.kit.rest('POST', path, body);

    // Assert
    expect([oneStore.status, fieldsOf(oneStore.body)['code']]).toEqual([403, 'customers.forbidden']);
    expect(viewer.status).toBe(403);
    expect([bans.standings.size, canceller.cancelled]).toEqual([0, []]);
  });

  it('shows the dialog counts: unshipped orders business-wide and those the caller may cancel', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const detail = await suite.kit.rest('GET', `/customers/${ids['a'] ?? ''}`);

    // Assert
    const counts = { ordersPlaced: 2, cancellable: 1, reasonRequired: false, cancelReasons: [] };
    expect(fieldsOf(detail.body)['block']).toEqual(counts);
  });

  it('refuses a cancel reason the order policy refuses with 422 and its code, banning nothing', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    refusal.code = 'order-ops.cancel-reason-unknown';
    const body = { reason: 'abusive', alsoCancelUnshipped: true, cancelReasonId: '999' };

    // Act
    const answer = await suite.kit.rest('POST', `/customers/${ids['a'] ?? ''}/block`, body);
    refusal.code = undefined;

    // Assert
    expect([answer.status, fieldsOf(answer.body)['code']]).toEqual([422, 'order-ops.cancel-reason-unknown']);
    expect([bans.standings.size, canceller.cancelled]).toEqual([0, []]);
  });

  it('bans first, cancels the unshipped orders in reach, skips the rest, and shows the ban on the customer', async () => {
    // Arrange
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const path = `/customers/${ids['a'] ?? ''}`;

    // Act
    const blocked = await suite.kit.rest('POST', `${path}/block`, {
      reason: 'refused_delivery',
      alsoCancelUnshipped: true,
    });
    const again = await suite.kit.rest('POST', `${path}/block`, { reason: 'refused_delivery' });
    const detail = await suite.kit.rest('GET', path);
    const rows = await suite.kit.activityOf(a, ACTIVITY_ACTIONS.CUSTOMER_BLOCKED);

    // Assert
    expect(blocked.body).toEqual({
      created: true,
      cancelled: 1,
      skipped: 1,
      failed: 0,
      inDoubt: 0,
      remaining: 0,
      madeForParcels: [],
    });
    expect(again.body).toEqual({
      created: false,
      cancelled: 0,
      skipped: 0,
      failed: 0,
      inDoubt: 0,
      remaining: 0,
      madeForParcels: [],
    });
    expect(canceller.cancelled).toEqual([orderIds['pending']]);
    expect(fieldsOf(detail.body)).toMatchObject({ isBanned: true, banReason: 'refused_delivery' });
    expect(rows.at(-1)?.diff).toMatchObject({
      reason: 'refused_delivery',
      cancelled: 1,
      skipped: 1,
      failed: 0,
      inDoubt: 0,
      remaining: 0,
    });
    expect(JSON.stringify(rows)).not.toContain(PHONE);
  });

  it("never reaches the other business's customer, and leaves its standing alone", async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const answer = await suite.kit.rest('POST', `/customers/${ids['b'] ?? ''}/block`, { reason: 'other' });
    const theirs = await bans.standingOf({ businessId: toBusinessId(suite.fixtures.b.businessId) }, PHONE);

    // Assert
    expect([answer.status, fieldsOf(answer.body)['code']]).toEqual([404, 'customers.not-found']);
    expect(theirs).toBeNull();
  });

  it('refuses a malformed body with its fields', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);

    // Act
    const answer = await suite.kit.rest('POST', `/customers/${ids['a'] ?? ''}/block`, { reason: 'bored', force: 1 });

    // Assert
    expect([answer.status, fieldsOf(answer.body)['code']]).toEqual([400, 'customers.invalid-input']);
  });

  it('unblocks: the ban is lifted and the customer row says so', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const path = `/customers/${ids['a'] ?? ''}`;

    // Act
    const unblocked = await suite.kit.rest('POST', `${path}/unblock`);
    const detail = await suite.kit.rest('GET', path);

    // Assert
    expect(unblocked.body).toEqual({ unbanned: true });
    expect(fieldsOf(detail.body)).toMatchObject({ isBanned: false, banReason: null });
  });

  it('refuses a write whose body is not JSON, so a cross-site form cannot send it (CSRF)', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const { port } = (suite.kit.app.getHttpServer() as Server).address() as AddressInfo;
    const path = `http://localhost:${String(port)}/customers/${ids['a'] ?? ''}`;
    const send = (method: string, to: string, contentType: string, body?: string) =>
      suite.kit.client.fetch(`${path}${to}`, { method, headers: { 'Content-Type': contentType }, body });

    // Act
    const form = await send('POST', '/block', 'application/x-www-form-urlencoded', 'reason=other');
    const text = await send('PATCH', '', 'text/plain', JSON.stringify({ internalNote: 'x' }));
    const bare = await send('POST', '/unblock', 'text/plain');
    const json = await send('POST', '/unblock', 'application/json; charset=utf-8');

    // Assert
    expect([form.status, text.status, bare.status, json.status]).toEqual([415, 415, 415, 200]);
    expect(((await form.json()) as Record<string, unknown>)['code']).toBe(REQUEST_ERROR_CODES.JSON_REQUIRED);
    expect(bans.standings.size).toBe(0);
  });

  // Last in the file: it spends the address's whole block budget (`customers-block-ip`, D4721).
  it('answers 429 once the address spent its block and unblock budget', async () => {
    // Arrange
    await suite.kit.asOwner(suite.fixtures.a);
    const capacity = RATE_LIMIT_POLICIES['customers-block-ip'].capacity;
    const statuses: number[] = [];

    // Act
    for (let sent = 0; sent <= capacity; sent += 1) {
      const path = sent % 2 === 0 ? '/customers/1/block' : '/customers/1/unblock';
      statuses.push((await suite.kit.rest('POST', path, { reason: 'other' })).status);
    }
    const limited = await suite.kit.rest('POST', '/customers/1/block', { reason: 'other' });

    // Assert
    expect(statuses[0]).toBe(404);
    expect(statuses.at(-1)).toBe(429);
    expect([limited.status, typeof fieldsOf(limited.body)['retryAfterSeconds']]).toEqual([429, 'number']);
  });
});

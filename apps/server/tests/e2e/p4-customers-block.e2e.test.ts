import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type CustomerRow,
  customerOnce,
  customerRowOf,
  customersCall,
  e164Of,
  placeOn,
  redeliver,
  statusesOf,
} from '../isolation/customers-world';
import { restAs, type SpamBusiness, spamSuite, submitFrom } from '../isolation/spam-world';
import { E2E_PORTS } from './support/ports';

const BOOT_TIMEOUT_MS = 300_000;
const PHONE = '0661304051';
const PHONE_E164 = e164Of(PHONE);
const DAY_MS = 86_400_000;

/**
 * The customer block end to end (P4.S7 Task 10, D4704-D4706): a block bans the buyer in every store of the business
 * only, cancels its unshipped orders and leaves a shipped one; unblock lets it order again; the projection keeps the
 * current standing however late or often its deliveries come.
 */
describe('P4 customer block', () => {
  const world = spamSuite('p4-customers-block', E2E_PORTS.p4CustomersBlock);
  let a: SpamBusiness;
  let b: SpamBusiness;
  let customer: CustomerRow;
  const orders: Record<'pending' | 'confirmed' | 'scheduled' | 'shipped', string> = {} as never;
  const asOwner = (method: 'GET' | 'POST', path: string, body?: unknown) =>
    customersCall(world, a.owner, a, { method, path, body });
  const ordersOfA = async (): Promise<number> =>
    (
      await world.sql<{ n: number }>('SELECT count(*)::int AS n FROM cod_order WHERE "businessId" = $1', [a.businessId])
    )[0]?.n ?? 0;

  beforeAll(async () => {
    ({ a, b } = await world.init());
    orders.pending = await placeOn(world, a.stores[0], PHONE);
    orders.confirmed = await placeOn(world, a.stores[0], PHONE);
    orders.scheduled = await placeOn(world, a.stores[1], PHONE);
    orders.shipped = await placeOn(world, a.stores[0], PHONE);
    await placeOn(world, b.stores[0], PHONE);
    const confirmed = await restAs(world, a.owner, a.stores[0], {
      method: 'POST',
      path: `/orders/confirm/${orders.confirmed}`,
    });
    const scheduleDate = new Date(Date.now() + DAY_MS).toISOString();
    const scheduled = await restAs(world, a.owner, a.stores[1], {
      method: 'POST',
      path: `/orders/schedule/${orders.scheduled}`,
      body: { scheduleDate },
    });
    if (confirmed.status !== 200 || scheduled.status !== 200) throw new Error('the order setup was refused');
    // Shipping is P5's carriers: no endpoint moves an order there yet.
    await world.sql('UPDATE cod_order SET status = $2 WHERE id = $1', [orders.shipped, 'Shipped']);
    customer = await customerOnce(world, a, PHONE_E164, (row) => row.ordersCount === 4);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await world.destroy();
  });

  it('bans, cancels the Pending, Confirmed and Scheduled orders, leaves the shipped one and shows the ban', async () => {
    // Act
    const blocked = await asOwner('POST', `/customers/${customer.id}/block`, {
      reason: 'fake_orders',
      alsoCancelUnshipped: true,
    });
    const detail = await asOwner('GET', `/customers/${customer.id}`);

    // Assert
    expect([blocked.status, blocked.body]).toEqual([
      200,
      { created: true, cancelled: 3, skipped: 0, failed: 0, inDoubt: 0, remaining: 0, madeForParcels: [] },
    ]);
    expect(await statusesOf(world, Object.values(orders))).toEqual({
      [orders.pending]: 'Cancelled',
      [orders.confirmed]: 'Cancelled',
      [orders.scheduled]: 'Cancelled',
      [orders.shipped]: 'Shipped',
    });
    expect(detail.body).toMatchObject({ isBanned: true, banReason: 'fake_orders' });
    // The timeline names the administrator who blocked (#527): the cancel's source is the platform's, the actor is staff.
    const cancelRows = await world.sql<{ actorKind: string; actorId: string | null }>(
      `SELECT "actorKind", "actorId" FROM order_event WHERE "codOrderId" = ANY($1::bigint[]) AND kind = 'status' AND "to" = 'Cancelled'`,
      [[orders.pending, orders.confirmed, orders.scheduled]],
    );
    expect(cancelRows).toHaveLength(3);
    expect(cancelRows.every((row) => row.actorKind === 'staff' && row.actorId !== null)).toBe(true);
    expect(await customerOnce(world, a, PHONE_E164, (row) => row.canceledCount === 3)).toMatchObject({
      isBanned: true,
      banReason: 'fake_orders',
    });
  });

  it('refuses the buyer in every store of A with no order written, and B still takes its order', async () => {
    // Arrange
    const before = await ordersOfA();

    // Act
    const inA = [
      await submitFrom(world, a.stores[0], { phone: PHONE }),
      await submitFrom(world, a.stores[1], { phone: PHONE }),
    ];
    const inB = await submitFrom(world, b.stores[0], { phone: PHONE });

    // Assert
    expect(inA.map((answer) => answer.status)).toEqual([403, 403]);
    expect(await ordersOfA()).toBe(before);
    expect(inB.status).toBe(201);
    expect(await customerRowOf(world, b, PHONE_E164)).toMatchObject({ isBanned: false, banReason: null });
  });

  it('unblocks: the customer shows no ban and the buyer orders in A again', async () => {
    // Act
    const unblocked = await asOwner('POST', `/customers/${customer.id}/unblock`, {});
    const detail = await asOwner('GET', `/customers/${customer.id}`);
    const placed = await submitFrom(world, a.stores[1], { phone: PHONE });

    // Assert
    expect(unblocked.body).toEqual({ unbanned: true });
    expect(detail.body).toMatchObject({ isBanned: false, banReason: null });
    expect(placed.status).toBe(201);
    expect(await customerOnce(world, a, PHONE_E164, (row) => row.ordersCount === 5)).toMatchObject({
      isBanned: false,
    });
  });

  it('keeps a re-ban when the first unban is delivered late, and a repeated delivery changes no count', async () => {
    // Arrange
    const reblocked = await asOwner('POST', `/customers/${customer.id}/block`, { reason: 'abusive' });
    const settled = await customerOnce(world, a, PHONE_E164, (row) => row.isBanned && row.ordersCount === 5);

    // Act
    await redeliver(world, a, 'customer.unbanned');
    await redeliver(world, a, 'customer.banned');
    await redeliver(world, a, 'order.placed');
    await redeliver(world, a, 'order.placed');

    // Assert
    expect(reblocked.body).toMatchObject({ created: true });
    expect(settled.banReason).toBe('abusive');
    expect(await customerRowOf(world, a, PHONE_E164)).toEqual(settled);
  });
});

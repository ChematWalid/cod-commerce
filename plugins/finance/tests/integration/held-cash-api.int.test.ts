import { describe, expect, it } from 'vitest';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { collectionsKit } from './collections-kit';
import { DELIVERED, RETURNED } from './held-orders-kit';

const kit = collectionsKit(953);
const { a, cashOf, collected, fee, newCarrier, order, ordersOf } = kit;

describe('what a carrier holds', () => {
  it('is every order that ended with cash, less the open charges', async () => {
    const carrier = await newCarrier();
    await order(a(), carrier, 3_500);
    await order(a(), carrier, 2_500, `${DELIVERED}, "exchangeCredit" = 1000`);
    await order(a(), carrier, 2_000, DELIVERED.replace('Delivered', 'Cancelled'));
    await order(a(), carrier, 2_500, `${DELIVERED}, "exchangeCredit" = 2500`);
    await order(a(), carrier, 900, `status = 'Shipped'`);
    await order(a(), carrier, 900, `status = 'Delivered'`);
    await fee(a(), carrier, 200);

    expect(await cashOf(carrier)).toMatchObject({
      ...{ name: 'Courier', isDeleted: false, held: '7000', orderCount: 3, openCharges: '200', balance: '6800' },
      ...{ paidToday: '0', lastCollection: null, oldestAt: '2026-12-10T10:00:00.000Z' },
    });
  });

  it('is below 0 when nothing is held and a fee is open, and counts what a returned parcel brought', async () => {
    const [owed, returned] = [await newCarrier(), await newCarrier()];
    await fee(a(), owed, 200);
    await order(a(), returned, 4_000, `${RETURNED}, "returnedCash" = 500`);
    await fee(a(), returned, 200);

    expect((await cashOf(owed))?.balance).toBe('-200');
    expect((await cashOf(returned))?.balance).toBe('300');
  });

  it('is not held while the parcel is lost, and is once it is not lost and delivered', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 2_000, `status = 'Returned', "lostAt" = now()`);
    const whileLost = await cashOf(carrier);
    await kit.sql(`UPDATE cod_order SET "lostAt" = NULL, ${DELIVERED} WHERE id = $1`, [id]);

    expect(whileLost).toBeUndefined();
    expect(await collected(carrier)).toMatchObject({ coveredAmount: 2_000, orderCount: 1 });
  });

  it('shows a delivery the carrier contradicts apart, and suggests leaving it out unless a part was accepted', async () => {
    const { businessId, stores } = a();
    const carrier = await newCarrier();
    const [disputed, partly] = [
      await order(a(), carrier, 2_000),
      await order(a(), carrier, 5_000, `${DELIVERED}, "acceptedTotal" = 2500`),
    ];
    for (const codOrderId of [disputed, partly]) {
      const parcelId = await insertParcel(kit.app(), await kit.scopeOf(businessId), {
        ...{ storeId: stores[0].id, codOrderId, orderId: codOrderId, carrierAccountId: carrier },
        ...{ batchId: '9', reference: `ref-${codOrderId}` },
      });
      await kit.sql(
        `UPDATE parcel SET state = 'dispatched', "trackingNumber" = $2, "trackingStatus" = 'delivered', "disputedAt" = now()
           WHERE id = $1`,
        [parcelId, `T-${codOrderId}`],
      );
    }

    const { rows, amount } = await ordersOf(carrier);
    expect(rows.map(({ id, suggestLeaveOut }) => [id, suggestLeaveOut])).toEqual([
      [disputed, true],
      [partly, false],
    ]);
    expect(amount).toBe('4500');
    expect(await cashOf(carrier)).toMatchObject({ held: '4500', disputed: { amount: '2000', orderCount: 1 } });
  });

  it('tells an order without an ended parcel apart, which no payout covers', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 1_000, DELIVERED.replace('"endId" = 1', '"endId" = NULL'));
    await order(a(), carrier, 2_000);
    const uncollectable = { amount: '1000', orderCount: 1 };

    expect(await cashOf(carrier)).toMatchObject({ held: '3000', uncollectable, balance: '2000' });
    expect(await ordersOf(carrier)).toMatchObject({ uncollectable, rows: [{ id, isCollectable: false }, {}] });
    expect(await collected(carrier)).toMatchObject({ coveredAmount: 2_000, difference: 0 });
  });

  it('comes page by page with the sum of all', async () => {
    const carrier = await newCarrier();
    const ids = [await order(a(), carrier, 1_000), await order(a(), carrier, 2_000)];

    const first = await ordersOf(carrier, { limit: '1' });
    const second = await ordersOf(carrier, { limit: '1', cursor: first.nextCursor ?? '' });

    expect([first.rows[0]?.id, second.rows[0]?.id, second.nextCursor]).toEqual([...ids, null]);
    expect([first.amount, second.amount, first.orderCount]).toEqual(['3000', '3000', 2]);
    expect(second.heldKey).toBe(first.heldKey);
  });
});

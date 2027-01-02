import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { insertParcel } from '../../../carriers/tests/integration/parcel-seed';
import { collectionsKit, refusalOf } from './collections-kit';
import { DELIVERED, RETURNED } from './held-orders-kit';

const kit = collectionsKit(953);
const { a, cashOf, collected, fee, newCarrier, order, ordersOf } = kit;

async function parcelOf(codOrderId: string, carrierAccountId: string): Promise<string> {
  const { businessId, stores } = a();
  const parcelId = await insertParcel(kit.app(), await kit.scopeOf(businessId), {
    ...{ storeId: stores[0].id, codOrderId, orderId: codOrderId, carrierAccountId },
    ...{ batchId: '9', reference: `ref-${codOrderId}` },
  });
  await kit.sql(
    `UPDATE parcel SET state = 'dispatched', "trackingNumber" = $2, "trackingStatus" = 'delivered' WHERE id = $1`,
    [parcelId, `T-${codOrderId}`],
  );
  return parcelId;
}
const disputeOf = (parcelId: string) => kit.sql('UPDATE parcel SET "disputedAt" = now() WHERE id = $1', [parcelId]);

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
    await order(a(), returned, 4_000, `${RETURNED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`);
    await fee(a(), returned, 200);

    expect((await cashOf(owed))?.balance).toBe('-200');
    expect((await cashOf(returned))?.balance).toBe('300');
  });

  it('shows a delivery the carrier contradicts apart, and suggests leaving it out unless a part was accepted', async () => {
    const carrier = await newCarrier();
    const [disputed, partly] = [
      await order(a(), carrier, 2_000),
      await order(
        a(),
        carrier,
        5_000,
        `${DELIVERED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500`,
      ),
    ];
    for (const id of [disputed, partly]) await disputeOf(await parcelOf(id, carrier));

    const { rows, amount } = await ordersOf(carrier);
    expect(rows.map(({ id, suggestLeaveOut }) => [id, suggestLeaveOut])).toEqual([
      [disputed, true],
      [partly, false],
    ]);
    expect(amount).toBe('4500');
    expect(await cashOf(carrier)).toMatchObject({ held: '4500', disputed: { amount: '2000', orderCount: 1 } });
    const leaveOutOrderIds = rows.filter(({ suggestLeaveOut }) => suggestLeaveOut).map(({ id }) => id);
    expect(await collected(carrier, { leaveOutOrderIds })).toMatchObject({ coveredAmount: 2_500, orderCount: 1 });
    expect(await Promise.all([disputed, partly].map(kit.payoutStateOf))).toEqual([null, 'paid']);
  });

  it('is refused with a new key when the carrier contradicts a delivery after it was read', async () => {
    const carrier = await newCarrier();
    const id = await order(a(), carrier, 2_000);
    const parcelId = await parcelOf(id, carrier);
    const heldKey = await kit.keyOf(carrier);
    await disputeOf(parcelId);

    const refused = await kit.collect({ deliveryAgentId: carrier, walletId: null, heldKey });

    expect(refusalOf(refused)).toEqual([409, C.HELD_CHANGED]);
    expect(refused.body).toMatchObject({ held: { held: '2000', orderCount: 1, heldKey: await kit.keyOf(carrier) } });
    expect(await kit.keyOf(carrier)).not.toBe(heldKey);
    expect(await kit.payoutStateOf(id)).toBeNull();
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

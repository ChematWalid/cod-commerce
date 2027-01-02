import { ACTIVITY_ACTIONS, customerDetailQuerySchema, type TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CustomerDetailService } from '../../application/customer-detail.service';
import { CustomerNotFoundError, CustomersForbiddenError } from '../../domain/errors';
import { buyerBansFake } from '../fakes/buyer-bans';
import { aBuyerOrder, buyerOrdersFake, type FakeBuyerOrder } from '../fakes/buyer-orders';
import { A, aCaller, aRecord, listWorld, S1, S2 } from '../fakes/customer-records';

const PHONE = '+213555123411';
/** Customers manage on S1 and spam's ban authority on every store: what the block endpoint asks. */
const BLOCKER = { manage: [S1], spamManage: [S1, S2], viewPhone: [S1, S2] };
const query = (input: Record<string, string> = {}) => customerDetailQuerySchema.parse(input);

/** The detail over one customer of A who ordered in S1 and S2, the caller seeing every order on `orderStores`. */
function detailWorld(
  orders: FakeBuyerOrder[],
  orderStores: readonly string[] = [S1, S2],
  cancelStores = [S1],
  customerStores = [S1, S2],
) {
  const world = listWorld([aRecord({ storeIds: customerStores })]);
  const service = new CustomerDetailService({
    customers: world.customers,
    orders: buyerOrdersFake(orders),
    reach: { fullStoresOf: () => Promise.resolve(orderStores) },
    cancels: {
      cancelStoresOf: () => Promise.resolve(cancelStores),
      cancelPolicyOf: () => Promise.resolve({ reasonRequired: false, cancelReasons: [] }),
    },
    transactions: { run: (scope: TenantScope, work) => work(scope) },
    activity: world.activity,
    bans: buyerBansFake(),
  });
  return { world, service };
}

describe('customer detail (D4703, D4710)', () => {
  it('answers the KPIs of the counters, in-progress and all orders, and the addresses with their counts', async () => {
    // Arrange
    const orders = [
      aBuyerOrder(A.businessId, S1, PHONE, { status: 'Delivered' }),
      aBuyerOrder(A.businessId, S1, PHONE, { status: 'Confirmed', deliveryType: 'stopdesk' }),
      aBuyerOrder(A.businessId, S2, PHONE, { status: 'Returned' }),
    ];
    const { service } = detailWorld(orders);

    // Act
    const detail = await service.detail(aCaller({ view: [S1, S2], viewPhone: [S1, S2] }), '7001', query());

    // Assert
    expect(detail.kpis).toEqual({
      orders: { count: 3, inProgress: 1 },
      delivered: { count: 1, of: 2, percent: 50 },
      returned: { count: 1, lastAt: '2026-11-20T10:00:00.000Z' },
      spent: 4500,
    });
    expect(detail.inProgress.items.map((order) => order.status)).toEqual(['confirmed']);
    expect(detail.orders).toMatchObject({ total: 3, page: 1 });
    expect(detail.addresses).toEqual([
      { wilayaCode: '16', communeOns: 1601, deliveryType: 'home', count: 2 },
      { wilayaCode: '16', communeOns: 1601, deliveryType: 'stopdesk', count: 1 },
    ]);
    expect([detail.phone, detail.phoneVisible]).toEqual([PHONE, true]);
  });

  it('shows the cash collected beside the total of an order that brought in less, and nothing new on others', async () => {
    const partly = { status: 'Delivered', total: 5_000, collected: 2_500, isPartlyAccepted: true } as const;
    const orders = [
      aBuyerOrder(A.businessId, S1, PHONE, partly),
      aBuyerOrder(A.businessId, S1, PHONE, { status: 'Returned', total: 3_500, collected: 0 }),
      aBuyerOrder(A.businessId, S1, PHONE, { status: 'Delivered', total: 1_000 }),
    ];
    const { service } = detailWorld(orders);

    const detail = await service.detail(aCaller({ view: [S1, S2] }), '7001', query());

    const [ordinary, back, kept] = detail.orders.items;
    expect(kept).toMatchObject({ total: 5_000, collected: 2_500, isPartlyAccepted: true });
    expect(back).toMatchObject({ total: 3_500, collected: 0 });
    expect(Object.keys(ordinary ?? {}).sort()).toEqual([
      ...['createdAt', 'id', 'itemCount', 'orderNumber', 'status', 'storeId', 'total'],
    ]);
  });

  describe('the cash of found parcels', () => {
    const made = { status: 'Delivered', isForFoundParcel: true } as const;
    const orders = [
      aBuyerOrder(A.businessId, S1, PHONE, { ...made, id: '91', orderNumber: '#91', collected: 3_000 }),
      aBuyerOrder(A.businessId, S2, PHONE, { ...made, id: '92', orderNumber: '#92', collected: 500 }),
      aBuyerOrder(A.businessId, S1, PHONE, { ...made, status: 'Shipped' }),
      aBuyerOrder('another', S1, PHONE, { ...made, collected: 9_000 }),
    ];

    it('is explained beside what was spent, with a link only to orders the caller may open', async () => {
      const [everywhere, oneStore, none] = [detailWorld(orders), detailWorld(orders, [S2]), detailWorld(orders, [])];
      const caller = aCaller({ view: [S1, S2] });

      const details = [everywhere, oneStore, none].map(({ service }) => service.detail(caller, '7001', query()));

      const linked = (await Promise.all(details)).map(({ foundParcels }) => foundParcels);
      expect(linked.map((found) => [found?.amount, found?.count])).toEqual(linked.map(() => [3_500, 2]));
      expect(linked.map((found) => found?.orders.map(({ id }) => id))).toEqual([['91', '92'], ['92'], []]);
    });

    it('is not mentioned when no found parcel brought in cash', async () => {
      const { service } = detailWorld([aBuyerOrder(A.businessId, S1, PHONE, { ...made, status: 'Shipped' })]);

      expect((await service.detail(aCaller({ view: [S1, S2] }), '7001', query())).foundParcels).toBeNull();
    });
  });

  it("lists only the orders of the caller's order reach, and masks the phone without view-phone everywhere", async () => {
    // Arrange
    const { service } = detailWorld([aBuyerOrder(A.businessId, S1, PHONE), aBuyerOrder(A.businessId, S2, PHONE)], [S2]);

    // Act
    const detail = await service.detail(aCaller({ view: [S1, S2], viewPhone: [S2] }), '7001', query());

    // Assert
    expect(detail.orders.items.map((order) => order.storeId)).toEqual([S2]);
    expect(detail.addresses).toEqual([expect.objectContaining({ count: 1 })]);
    expect([detail.phone, detail.phoneVisible]).toEqual(['0555 •• •• 11', false]);
  });

  it("counts the block dialog's unshipped orders business-wide and those in the caller's cancel reach", async () => {
    // Arrange
    const { service } = detailWorld(
      [
        aBuyerOrder(A.businessId, S1, PHONE),
        aBuyerOrder(A.businessId, S2, PHONE, { status: 'Confirmed' }),
        aBuyerOrder(A.businessId, S1, PHONE, { status: 'Shipped' }),
      ],
      [S1],
      [S1],
    );

    // Act
    const detail = await service.detail(aCaller({ view: [S1], ...BLOCKER }), '7001', query());

    // Assert
    expect(detail.block).toEqual({ ordersPlaced: 2, cancellable: 1, reasonRequired: false, cancelReasons: [] });
    expect(detail.mayBlock).toBe(true);
  });

  it('answers mayBlock false and no block counts to a caller the block endpoint refuses', async () => {
    // Arrange
    const { service } = detailWorld([aBuyerOrder(A.businessId, S1, PHONE)]);
    const oneStoreSpam = { ...BLOCKER, spamManage: [S1] };

    // Act
    const viewer = await service.detail(aCaller({ view: [S1, S2] }), '7001', query());
    const partial = await service.detail(aCaller({ view: [S1], ...oneStoreSpam }), '7001', query());

    // Assert
    expect([viewer.mayBlock, viewer.block, partial.mayBlock, partial.block]).toEqual([false, null, false, null]);
  });

  it('answers mayEditNote by the stores the customer ordered in, as the note write decides', async () => {
    // Arrange
    const { service } = detailWorld([aBuyerOrder(A.businessId, S1, PHONE)], [S1, S2], [S1], [S1]);

    // Act
    const inStore = await service.detail(aCaller({ view: [S1], manage: [S1] }), '7001', query());
    const elsewhere = await service.detail(aCaller({ view: [S1], manage: [S2] }), '7001', query());
    const viewer = await service.detail(aCaller({ view: [S1] }), '7001', query());

    // Assert
    expect([inStore.mayEditNote, elsewhere.mayEditNote, viewer.mayEditNote]).toEqual([true, false, false]);
  });

  it('omits the ban standing unless the caller may block or holds spam view on every store (D4718)', async () => {
    // Arrange
    const world = listWorld([aRecord({ storeIds: [S1], isBanned: true, banReason: 'abusive' })]);
    const service = new CustomerDetailService({
      customers: world.customers,
      orders: buyerOrdersFake([]),
      reach: { fullStoresOf: () => Promise.resolve([S1]) },
      cancels: {
        cancelStoresOf: () => Promise.resolve([]),
        cancelPolicyOf: () => Promise.resolve({ reasonRequired: false, cancelReasons: [] }),
      },
      transactions: { run: (scope: TenantScope, work) => work(scope) },
      activity: world.activity,
      bans: buyerBansFake(),
    });

    // Act
    const hidden = await service.detail(aCaller({ view: [S1], spamView: [S1] }), '7001', query());
    const viewer = await service.detail(aCaller({ view: [S1], spamView: [S1, S2] }), '7001', query());

    // Assert
    expect(hidden).not.toHaveProperty('isBanned');
    expect(hidden).not.toHaveProperty('banReason');
    expect(hidden).not.toHaveProperty('bannedAt');
    expect([viewer.isBanned, viewer.banReason, viewer.mayBlock]).toEqual([true, 'abusive', false]);
  });

  it("answers a one-store viewer the contact of the latest order in its stores, never another store's (D4722)", async () => {
    // Arrange
    const { service } = detailWorld([
      aBuyerOrder(A.businessId, S1, PHONE, { name: 'Sara', wilayaCode: '31', communeOns: 3101 }),
      aBuyerOrder(A.businessId, S2, PHONE, { name: 'Nadia' }),
    ]);

    // Act
    const limited = await service.detail(aCaller({ view: [S1] }), '7001', query());
    const all = await service.detail(aCaller({ view: [S1, S2] }), '7001', query());

    // Assert
    expect(limited).toMatchObject({ name: 'Sara', wilayaCode: '31', communeOns: 3101 });
    expect(all).toMatchObject({ name: 'Amina', wilayaCode: '16' });
  });

  it('answers not found for a customer outside the caller stores and an unknown id', async () => {
    // Arrange
    const world = listWorld([aRecord({ storeIds: [S1] })]);
    const service = new CustomerDetailService({
      customers: world.customers,
      orders: buyerOrdersFake([]),
      reach: { fullStoresOf: () => Promise.resolve([]) },
      cancels: {
        cancelStoresOf: () => Promise.resolve([]),
        cancelPolicyOf: () => Promise.resolve({ reasonRequired: false, cancelReasons: [] }),
      },
      transactions: { run: (scope: TenantScope, work) => work(scope) },
      activity: world.activity,
      bans: buyerBansFake(),
    });

    // Act
    const outside = service.detail(aCaller({ view: [S2] }), '7001', query());
    const unknown = service.detail(aCaller({ view: [S1, S2] }), '404', query());

    // Assert
    await expect(outside).rejects.toBeInstanceOf(CustomerNotFoundError);
    await expect(unknown).rejects.toBeInstanceOf(CustomerNotFoundError);
  });

  it('writes the note for a manager and records the field, never the text', async () => {
    // Arrange
    const { world, service } = detailWorld([]);

    // Act
    const answer = await service.writeNote(aCaller({ manage: [S1] }), '7001', { internalNote: 'calls after 18:00' });
    const refused = service.writeNote(aCaller({ view: [S1, S2] }), '7001', { internalNote: 'x' });

    // Assert
    expect(answer).toEqual({ id: '7001', internalNote: 'calls after 18:00' });
    expect(world.notes.get('7001')).toBe('calls after 18:00');
    expect(world.recorded).toEqual([
      expect.objectContaining({
        action: ACTIVITY_ACTIONS.CUSTOMER_NOTE_UPDATED,
        diff: { changedFields: ['internalNote'] },
      }),
    ]);
    expect(JSON.stringify(world.recorded)).not.toContain('18:00');
    await expect(refused).rejects.toBeInstanceOf(CustomersForbiddenError);
  });
});

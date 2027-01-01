import { toStoreId } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { BuyerOrders } from '../../infrastructure/buyer-orders.reader';
import { CodOrderReader } from '../../infrastructure/cod-order.reader';
import { CodOrderHistoryRepository } from '../../infrastructure/cod-order-history.repository';
import { OrderSamples } from '../../infrastructure/order-samples.repository';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';
import { storeContext } from './order-mechanics-kit';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 466;
const PHONE = '+213661888001';

describe('an order made for a found parcel, next to the one the buyer placed', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-found-order-readers');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  let first: { id: string };
  let made: { id: string; orderId: string };
  const buyers = (): BuyerOrders => server.app.get(BuyerOrders);
  const reader = (): CodOrderReader => server.app.get(CodOrderReader);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 50_000);
    const { a } = fixtures;
    first = await kit.seedOrder(a, a.stores[0], { phone: PHONE, name: 'Ordered' });
    made = await kit.seedOrder(a, a.stores[0], { phone: PHONE, name: 'Made' });
    await kit.linkToFirst(made.id, first.id);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('is no twin of it, from either side', async () => {
    const { a } = fixtures;
    const scope = await kit.scopeOf(a);

    const twins = [
      await reader().twinsOf(scope, storesOf(a), first.id),
      await reader().twinsOf(scope, storesOf(a), made.id),
    ];

    expect(twins).toEqual([[], []]);
  });

  it('adds nothing to what the buyer ordered before, nor to the spam samples', async () => {
    const { a } = fixtures;
    const scope = await kit.scopeOf(a);
    const storeId = toStoreId(a.stores[0].id);
    const ctx = asOperationContext(await storeContext(server.app, a.stores[0]));

    const count = await server.app
      .get(CodOrderHistoryRepository)
      .orderCountOf(ctx, { businessId: scope.businessId, storeId }, PHONE);
    const since = new Date('2025-12-01T00:00:00Z');
    const samples = await server.app.get(OrderSamples).recent(ctx, scope, storeId, { since, limit: 100 });

    expect(count).toBe(1);
    expect(samples.filter(({ phoneE164 }) => phoneE164 === PHONE).map(({ customerName }) => customerName)).toEqual([
      'Ordered',
    ]);
  });

  it("is left out of the buyer's history", async () => {
    const { a } = fixtures;

    const history = await reader().phoneHistoryOf(await kit.scopeOf(a), made.id, { allStoreIds: storesOf(a) }, 10);

    expect(history?.byStatus).toEqual([{ status: 'Pending', isLost: false, count: 1 }]);
    expect(history?.latest.map(({ id }) => id)).toEqual([first.id]);
  });

  it('is found from the first order by its own business only', async () => {
    const { a, b } = fixtures;

    const [own, foreign] = [await kit.scopeOf(a), await kit.scopeOf(b)];

    expect(await reader().madeForParcelsOf(own, first.id)).toMatchObject([{ id: made.id, orderId: made.orderId }]);
    expect(await reader().madeForParcelsOf(own, made.id)).toEqual([]);
    expect(await reader().madeForParcelsOf(foreign, first.id)).toEqual([]);
  });

  it('counts the cash of an order made for a found parcel, and not the order', async () => {
    const { a, b } = fixtures;
    const phone = '+213661777002';
    const scope = await kit.scopeOf(a);
    const first = await kit.seedOrder(a, a.stores[0], { phone, status: 'Cancelled', total: 1_000, name: 'Ordered' });
    const made = await kit.seedOrder(a, a.stores[0], {
      ...{ phone, status: 'Delivered', total: 1_200, name: 'Made', communeOns: 1699, at: '2026-05-01T00:00:00Z' },
    });
    await kit.linkToFirst(made.id, first.id);

    const stats = await buyers().statsOf(scope, phone);
    const page = await buyers().ordersOf(scope, [a.stores[0].id], phone, { offset: 0, limit: 10 });
    const madeIn = (...stores: string[]) => buyers().madeForParcelsOf(scope, stores, phone, ['Delivered']);
    const paid = await buyers().paidForParcelsOf(scope, phone);
    const madeForParcels = [await madeIn(a.stores[0].id), await madeIn(a.stores[1].id)];
    const addresses = await buyers().addressesOf(scope, [a.stores[0].id], phone);
    const contacts = await buyers().contactsOf(scope, [a.stores[0].id], [phone]);

    expect(stats).toMatchObject({
      ...{ ordersCount: 1, deliveredCount: 0, canceledCount: 1, spent: 1_200, name: 'Ordered' },
      lastOrderAt: new Date('2026-01-01T00:00:00Z'),
    });
    expect(page.items.map(({ id }) => id)).toEqual([first.id]);
    const foreign = await kit.scopeOf(b);
    expect(await buyers().madeForParcelsOf(foreign, [a.stores[0].id], phone, ['Delivered'])).toEqual([]);
    expect(paid).toEqual([
      { id: made.id, storeId: a.stores[0].id, orderNumber: expect.any(String) as string, collected: 1_200 },
    ]);
    expect(await buyers().paidForParcelsOf(foreign, phone)).toEqual([]);
    expect(madeForParcels).toMatchObject([[{ storeId: a.stores[0].id }], []]);
    expect(addresses).toHaveLength(1);
    expect([...contacts.values()].map(({ name }) => name)).toEqual(['Ordered']);
  });

  it('lets no order link to one of another business, another store, or itself', async () => {
    const { a, b } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0], {});
    const otherStore = await kit.seedOrder(a, a.stores[1], {});
    const otherBusiness = await kit.seedOrder(b, b.stores[0], {});

    for (const { id } of [otherStore, otherBusiness]) {
      await expect(kit.linkToFirst(order.id, id)).rejects.toThrow('foreign key');
    }
    await expect(kit.linkToFirst(order.id, order.id)).rejects.toThrow('CHK_cod_order_found_parcel_of');
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { sql } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aStockLocation, aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderProcessKit, orderProcessSuite } from './order-process-kit';

const suite = orderProcessSuite(962, 'test-order-ops-process-isolation');
const kit = orderProcessKit(suite);

describe('order-ops process hooks between two businesses (CLAUDE.md §3a.10)', () => {
  const storeA = () => suite.fixtures.a.stores[0];
  const storeB = () => suite.fixtures.b.stores[0];
  let variantA: string;
  let variantB: string;

  beforeAll(async () => {
    await aStockLocation(suite.app, storeA());
    await aStockLocation(suite.app, storeB());
    variantA = await aTrackedVariant(suite.app, storeA(), 'Kept kaftan', { listPrice: 2_500, stockOnHand: 5 });
    variantB = await aTrackedVariant(suite.app, storeB(), 'Moved kaftan', { listPrice: 2_500, stockOnHand: 5 });
  });

  it("moves B's order as the superadmin and on B's channel without touching A's rows", async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const orderA = await kit.place(storeA(), variantA);
    const orderB = await kit.place(storeB(), variantB);
    const before = await kit.businessRowsOf(a.businessId);
    const stockA = await kit.stockOf(variantA);

    // Act
    await kit.moveAsSuperAdmin(orderB.orderId, 'Scheduled');
    await kit.move(storeB(), orderB.orderId, 'Cancelled');

    // Assert
    expect(await kit.businessRowsOf(a.businessId)).toEqual(before);
    expect(await kit.stockOf(variantA)).toEqual(stockA);
    expect(await kit.eventsOf(orderA.codOrderId)).toEqual([]);
    expect(await kit.rowOf(orderB.codOrderId)).toMatchObject({
      status: 'Cancelled',
      businessId: b.businessId,
      storeId: storeB().id,
    });
    expect(await kit.eventsOf(orderB.codOrderId)).toEqual(['Pending>Scheduled/staff', 'Scheduled>Cancelled/system']);
    const scopes = await sql(
      suite.app,
      'SELECT DISTINCT "businessId", "storeId" FROM order_event WHERE "codOrderId" = $1',
      [orderB.codOrderId],
    );
    expect(scopes).toEqual([{ businessId: b.businessId, storeId: storeB().id }]);
    expect((await kit.countsOf(storeB())).counted).toEqual((await kit.countsOf(storeB())).actual);
  });
});

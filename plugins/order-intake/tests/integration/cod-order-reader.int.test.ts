import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderReader } from '../../infrastructure/cod-order.reader';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 967;
const REASON = '501';
const OTHER_REASON = '502';
const STORE_REASON = '503';

/** The reader order-ops loads `cod_order` through (D4100, M2), on a real Postgres with two businesses. */
describe('cod order reader', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-reader');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const reader = (): CodOrderReader => server.app.get(CodOrderReader);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 30_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('reads an order of the business by its public id, with its lines', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[1]);

    // Act
    const view = await reader().findById(await kit.scopeOf(a), storesOf(a), order.id);

    // Assert
    expect(view).toEqual({
      id: order.id,
      orderId: order.orderId,
      storeId: a.stores[1].id,
      orderNumber: null,
      status: 'Pending',
      statusSince: new Date('2026-01-01T00:00:00.000Z'),
      deviceId: '00000000-0000-4000-8000-000000000001',
      assigneeId: null,
      isSpam: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      customStatusId: null,
      cancelReasonId: null,
      scheduledAt: null,
      confirmedAt: null,
      carrierAccountId: null,
      trackingStatus: null,
      exchange: null,
      foundParcelOfOrderId: null,
      outcome: { collected: null, acceptance: null, takesAcceptance: false },
      items: [{ variantId: '7', quantity: 2 }],
    });
  });

  it("answers nothing for another business's order or an unknown id", async () => {
    // Arrange
    const { a, b } = fixtures;
    const foreign = await kit.seedOrder(b, b.stores[0]);

    // Act
    const crossed = await reader().findById(await kit.scopeOf(a), storesOf(a, b), foreign.id);
    const unknown = await reader().findById(await kit.scopeOf(a), storesOf(a), '999999');

    // Assert
    expect([crossed, unknown]).toEqual([null, null]);
  });

  it("counts each business's orders per cancel reason, and never another business's", async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.seedOrder(a, a.stores[0], { status: 'Cancelled', cancelReasonId: REASON });
    await kit.seedOrder(a, a.stores[1], { status: 'Cancelled', cancelReasonId: REASON });
    await kit.seedOrder(a, a.stores[0], { status: 'Cancelled', cancelReasonId: OTHER_REASON });
    await kit.seedOrder(b, b.stores[0], { status: 'Cancelled', cancelReasonId: REASON });

    // Act
    const inA = await reader().countByCancelReason(await kit.scopeOf(a), storesOf(a, b));
    const inB = await reader().countByCancelReason(await kit.scopeOf(b), storesOf(a, b));

    // Assert
    const byReason = (counts: typeof inA) =>
      [...counts].sort((x, y) => x.cancelReasonId.localeCompare(y.cancelReasonId));
    expect(byReason(inA)).toEqual([
      { cancelReasonId: REASON, count: 2 },
      { cancelReasonId: OTHER_REASON, count: 1 },
    ]);
    expect(inB).toEqual([{ cancelReasonId: REASON, count: 1 }]);
  });

  it("answers nothing of the business's other store to a member limited to one store", async () => {
    // Arrange
    const { a } = fixtures;
    const [reached, other] = [a.stores[0], a.stores[1]];
    const hidden = await kit.seedOrder(a, other, { status: 'Cancelled', cancelReasonId: STORE_REASON });
    await kit.seedOrder(a, reached, { status: 'Cancelled', cancelReasonId: STORE_REASON });
    const scope = await kit.scopeOf(a);

    // Act
    const found = await reader().findById(scope, [reached.id], hidden.id);
    const noStores = await reader().findById(scope, [], hidden.id);
    const counts = await reader().countByCancelReason(scope, [reached.id]);

    // Assert
    expect([found, noStores]).toEqual([null, null]);
    expect(counts.filter((count) => count.cancelReasonId === STORE_REASON)).toEqual([
      { cancelReasonId: STORE_REASON, count: 1 },
    ]);
  });
});

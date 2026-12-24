import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderReader } from '../../infrastructure/cod-order.reader';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { CodOrdersKit } from './cod-orders-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';
import { sqlOf } from './order-mechanics-kit';

const BOOT_TIMEOUT_MS = 300_000;
const SNOWFLAKE_WORKER_ID = 952;
const PHONE = '+213555000111';
const OTHER_PHONE = '+213555000222';
const SHIRT = '501';
const SCARF = '502';
const EARLY = '2026-12-01T09:00:00.000000Z';
const MORNING = '2026-12-01T10:00:00.000000Z';
const EVENING = '2026-12-01T20:00:00.000000Z';
const THREE_DAYS_LATER = '2026-12-04T10:00:00.000000Z';

/** Duplicate detection on the merchant order list (P4.S5 Task 13, D4512): a read query, no stored flag. */
describe('codOrders flags duplicate orders', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-duplicates', {
    plugins: [RbacPlugin],
    partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
  });
  let fixtures: TwoBusinesses;
  let kit: CodOrdersKit;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = new CodOrdersKit(server.app, adminClient);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('flags pending orders of one store, phone and variant inside the window, and no others', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const seed = (id: string, createdAt: string, rest: { phone?: string; variantId?: string; status?: string }) =>
      kit.seed({ id, business: a, store, createdAt, phone: PHONE, variantId: SHIRT, ...rest });
    await seed('9601', MORNING, {});
    await seed('9602', EVENING, {});
    await seed('9603', MORNING, { variantId: SCARF });
    await seed('9604', MORNING, { phone: OTHER_PHONE });
    await seed('9605', THREE_DAYS_LATER, {});
    await seed('9606', MORNING, { phone: '+213555000333' });
    await seed('9607', MORNING, { phone: '+213555000333', status: 'Cancelled' });
    await seed('9609', MORNING, { phone: '+213555000444' });
    await kit.seed({
      id: '9608',
      business: a,
      store: a.stores[1],
      createdAt: EVENING,
      phone: '+213555000444',
      variantId: SHIRT,
    });
    await kit.signIn(a.owner, store);

    // Act
    const page = await kit.codOrders({ storeId: store.id, first: 100 });

    // Assert
    const flagged = Object.fromEntries(page.items.map((item) => [item.id, item.isDuplicate]));
    expect(flagged).toEqual({
      '9601': true,
      '9602': true,
      '9603': false,
      '9604': false,
      '9605': false,
      '9606': false,
      '9607': false,
      '9609': false,
    });
  });

  it('filters the list to the duplicates, or to the others', async () => {
    // Arrange
    const store = fixtures.a.stores[0];
    await kit.signIn(fixtures.a.owner, store);

    // Act
    const duplicates = await kit.codOrders({ storeId: store.id, first: 100, isDuplicate: true });
    const others = await kit.codOrders({ storeId: store.id, first: 100, isDuplicate: false });

    // Assert
    expect(duplicates.items.map((item) => item.id).sort()).toEqual(['9601', '9602']);
    expect(others.items.map((item) => item.id).sort()).toEqual(['9603', '9604', '9605', '9606', '9607', '9609']);
  });

  it("never lets A's orders mark B's as duplicates, nor B's mark A's", async () => {
    // Arrange
    const { a, b } = fixtures;
    const store = b.stores[0];
    await kit.seed({ id: '9611', business: b, store, createdAt: MORNING, phone: PHONE, variantId: SHIRT });
    await kit.signIn(b.owner, store);

    // Act
    const seenByB = await kit.codOrders({ storeId: store.id, first: 100 });
    const duplicatesOfB = await kit.codOrders({ storeId: store.id, first: 100, isDuplicate: true });
    await kit.signIn(a.owner, a.stores[0]);
    const seenByA = await kit.codOrders({ storeId: a.stores[0].id, first: 100, isDuplicate: true });

    // Assert
    expect(seenByB.items.map((item) => [item.id, item.isDuplicate])).toEqual([['9611', false]]);
    expect(duplicatesOfB.items).toEqual([]);
    expect(seenByA.items.map((item) => item.id).sort()).toEqual(['9601', '9602']);
  });

  it('counts an exchange nowhere as a duplicate: not on its badge, the filter or the merge (P5.S3, R23)', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const phone = '+213555000666';
    await kit.seed({ id: '9631', business: a, store, createdAt: EARLY, phone, variantId: SHIRT });
    await kit.seed({ id: '9632', business: a, store, createdAt: MORNING, phone, variantId: SHIRT });
    await kit.seed({ id: '9633', business: a, store, createdAt: EVENING, phone, variantId: SHIRT });
    // An exchange and one ordinary order alone: neither is the other's duplicate.
    const alone = '+213555000777';
    await kit.seed({ id: '9634', business: a, store, createdAt: MORNING, phone: alone, variantId: SHIRT });
    await kit.seed({ id: '9635', business: a, store, createdAt: EVENING, phone: alone, variantId: SHIRT });
    await sqlOf(server.app)(
      'UPDATE cod_order SET "exchangeOfOrderId" = 9601, "exchangeCredit" = 0 WHERE id = ANY($1)',
      [['9631', '9634']],
    );
    await kit.signIn(a.owner, store);

    // Act
    const reader = server.app.get(CodOrderReader);
    const scope = await projectionKit(server.app, 0).scopeOf(a);
    const page = await kit.codOrders({ storeId: store.id, first: 100 });
    const duplicates = await kit.codOrders({ storeId: store.id, first: 100, isDuplicate: true });
    const twinsOf = (id: string) => reader.twinsOf(scope, storesOf(a), id);
    const twins = await Promise.all(['9631', '9633', '9634', '9635'].map(twinsOf));

    // Assert
    const seeded = ['9631', '9632', '9633', '9634', '9635'];
    const badged = page.items.filter((item) => item.isDuplicate && seeded.includes(item.id)).map((item) => item.id);
    expect(badged.sort()).toEqual(['9632', '9633']);
    expect(
      duplicates.items
        .map((item) => item.id)
        .filter((id) => seeded.includes(id))
        .sort(),
    ).toEqual(['9632', '9633']);
    expect(twins).toEqual([[], ['9632'], [], []]);
  });

  it('reads the twins of one order oldest first, within the reach, and none for a non-pending one (P4.S5b)', async () => {
    // Arrange
    const { a, b } = fixtures;
    const store = a.stores[0];
    const reader = server.app.get(CodOrderReader);
    const scopeOf = projectionKit(server.app, 0).scopeOf;
    await kit.seed({ id: '9621', business: a, store, createdAt: EVENING, phone: '+213555000555', variantId: SHIRT });
    await kit.seed({ id: '9622', business: a, store, createdAt: MORNING, phone: '+213555000555', variantId: SHIRT });
    await kit.seed({ id: '9623', business: a, store, createdAt: MORNING, phone: '+213555000555', variantId: SCARF });
    await kit.seed({ id: '9625', business: a, store, createdAt: EARLY, phone: '+213555000555', variantId: SHIRT });
    await kit.seed({
      id: '9624',
      business: b,
      store: b.stores[0],
      createdAt: MORNING,
      phone: '+213555000555',
      variantId: SHIRT,
    });

    // Act
    const twins = await reader.twinsOf(await scopeOf(a), storesOf(a), '9621');
    const outOfReach = await reader.twinsOf(await scopeOf(a), [a.stores[1].id], '9621');
    const fromB = await reader.twinsOf(await scopeOf(b), storesOf(a, b), '9621');
    const ofCancelled = await reader.twinsOf(await scopeOf(a), storesOf(a), '9607');
    const ofFirst = await reader.twinsOf(await scopeOf(a), storesOf(a), '9601');

    // Assert
    expect(twins).toEqual(['9625', '9622']);
    expect([outOfReach, fromB, ofCancelled]).toEqual([[], [], []]);
    expect(ofFirst).toEqual(['9602']);
  });
});

import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { createTwoBusinesses, failureOf, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrdersKit } from './cod-orders-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 983;
const FORBIDDEN = 'FORBIDDEN';
const USER_INPUT_ERROR = 'USER_INPUT_ERROR';
/** No store has this id: snowflakes are far larger. */
const UNKNOWN_STORE_ID = '1';
/** Three rows in one millisecond: a cursor cut to the millisecond would lose the third (D3445). */
const SAME_MILLISECOND = {
  oldest: '2026-11-29T10:00:00.000100Z',
  newest: '2026-11-29T10:00:00.000200Z',
};

/** What Postgres says of a time it cannot read; it must never reach a client (D2136). */
const DRIVER_TEXT = /out of range|timestamptz|QueryFailed/i;

/** A failed GraphQL answer as `SimpleGraphQLClient` rejects it. */
interface GraphQlRejection {
  readonly response?: { readonly errors?: readonly { readonly extensions?: { readonly code?: string } }[] };
}

/** The GraphQL error codes of a call that must fail, and the whole answer as text. */
async function rejectionOf(call: Promise<unknown>): Promise<{ codes: readonly string[]; text: string }> {
  const rejection = await call.then(
    () => {
      throw new Error('Expected the GraphQL call to fail, but it succeeded');
    },
    (error: unknown) => error as GraphQlRejection,
  );
  const errors = rejection.response?.errors ?? [];
  return {
    codes: errors.map((entry) => entry.extensions?.code ?? 'NO_CODE'),
    text: JSON.stringify(rejection.response ?? null),
  };
}

/** The merchant `codOrders` keyset list over `cod_order` (P3.S4 Task 10, D3419, D3423). */
describe('codOrders lists the cod_order read model for merchants', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-orders', {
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

  it('lists pending orders newest first with a working cursor', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    await kit.seed({ id: '9101', business: a, store, createdAt: SAME_MILLISECOND.oldest });
    await kit.seed({ id: '9102', business: a, store, createdAt: SAME_MILLISECOND.newest });
    await kit.seed({ id: '9103', business: a, store, createdAt: SAME_MILLISECOND.newest });
    await kit.signIn(a.owner, store);

    // Act
    const first = await kit.codOrders({ storeId: store.id, status: 'Pending', first: 2 });
    const second = await kit.codOrders({ storeId: store.id, status: 'Pending', first: 2, after: first.nextCursor });

    // Assert
    expect(first.items.map((item) => item.id)).toEqual(['9103', '9102']);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map((item) => item.id)).toEqual(['9101']);
    expect(second.nextCursor).toBeNull();
  });

  it("business A never sees business B's orders", async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.seed({ id: '9201', business: b, store: b.stores[0], createdAt: '2026-11-29T11:00:00.000000Z' });
    await kit.seed({ id: '9202', business: a, store: a.stores[1], createdAt: '2026-11-29T11:00:00.000000Z' });
    await kit.signIn(a.owner, a.stores[0]);

    // Act
    const everyStore = await kit.codOrders();
    const secondStore = await kit.codOrders({ storeId: a.stores[1].id });

    // Assert
    const aStores = a.stores.map((store) => store.id);
    expect(everyStore.items.map((item) => item.id)).toEqual(['9202', '9103', '9102', '9101']);
    expect(everyStore.items.every((item) => aStores.includes(item.storeId))).toBe(true);
    expect(secondStore.items.map((item) => item.id)).toEqual(['9202']);
  });

  it("A's admin asking codOrders(B's storeId) is refused", async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.signIn(a.owner, a.stores[0]);

    // Act
    const foreign = await failureOf(kit.codOrders({ storeId: b.stores[0].id }));
    const unknown = await failureOf(kit.codOrders({ storeId: UNKNOWN_STORE_ID }));

    // Assert
    expect(foreign.codes).toEqual([FORBIDDEN]);
    expect(foreign.data).toBeNull();
    expect(unknown.codes).toEqual([FORBIDDEN]);
  });

  it('a member without orders.view-all sees only assigned rows', async () => {
    // Arrange
    const { a } = fixtures;
    const memberId = await kit.signInAsMember(a, ['orders.view']);
    await kit.seed({ id: '9301', business: a, store: a.stores[0], createdAt: '2026-11-29T12:00:00.000000Z' });
    await kit.seed({
      id: '9302',
      business: a,
      store: a.stores[1],
      createdAt: '2026-11-29T12:00:00.000000Z',
      assigneeId: memberId,
    });

    // Act
    const page = await kit.codOrders();

    // Assert
    expect(page.items.map((item) => item.id)).toEqual(['9302']);
    expect(page.items[0]?.assigneeId).toBe(memberId);
  });

  it('orders.view on one store never lists another store of the business', async () => {
    // Arrange
    const { a } = fixtures;
    const memberId = await kit.signInAsSplitMember(a, ['orders.view'], ['orders.create']);
    const [first, second] = a.stores;
    await kit.seed({
      id: '9401',
      business: a,
      store: first,
      createdAt: '2026-11-29T13:00:00.000000Z',
      assigneeId: memberId,
    });
    await kit.seed({
      id: '9402',
      business: a,
      store: second,
      createdAt: '2026-11-29T13:00:00.000000Z',
      assigneeId: memberId,
    });

    // Act
    const named = await failureOf(kit.codOrders({ storeId: second.id }));
    const everyStore = await kit.codOrders({ first: 100 });

    // Assert
    expect(named.codes).toEqual([FORBIDDEN]);
    expect(named.data).toBeNull();
    expect(everyStore.items.map((item) => item.id)).toEqual(['9401']);
  });

  it('orders.view-all on one store does not widen another store past assigned rows', async () => {
    // Arrange
    const { a } = fixtures;
    const memberId = await kit.signInAsSplitMember(a, ['orders.view', 'orders.view-all'], ['orders.view']);
    const [first, second] = a.stores;
    const at = '2026-11-29T14:00:00.000000Z';
    await kit.seed({ id: '9501', business: a, store: first, createdAt: at });
    await kit.seed({ id: '9502', business: a, store: second, createdAt: at });
    await kit.seed({ id: '9503', business: a, store: second, createdAt: at, assigneeId: memberId });

    // Act
    const everyStore = await kit.codOrders({ first: 100 });
    const secondStore = await kit.codOrders({ storeId: second.id, first: 100 });

    // Assert
    const everyId = everyStore.items.map((item) => item.id);
    expect(everyId).toEqual(expect.arrayContaining(['9501', '9503']));
    expect(everyId).not.toContain('9502');
    expect(everyStore.items.filter((item) => item.storeId === second.id).map((item) => item.id)).toEqual(['9503']);
    expect(secondStore.items.map((item) => item.id)).toEqual(['9503']);
  });

  it('a member without orders.view is refused', async () => {
    // Arrange
    await kit.signInAsMember(fixtures.a, ['orders.create']);

    // Act
    const failure = await failureOf(kit.codOrders());

    // Assert
    expect(failure.codes).toEqual([FORBIDDEN]);
  });

  it('an unknown cursor answers a validation error', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.signIn(a.owner, a.stores[0]);

    // Act
    const garbage = await failureOf(kit.codOrders({ after: 'not-a-cursor' }));
    const unknownStatus = await failureOf(kit.codOrders({ status: 'Shipped' }));

    // Assert
    expect(garbage.codes).toEqual([USER_INPUT_ERROR]);
    expect(unknownStatus.codes).toEqual([USER_INPUT_ERROR]);
  });

  it('a cursor naming a date Postgres refuses answers a validation error with no driver text', async () => {
    // Arrange
    const { a } = fixtures;
    await kit.signIn(a.owner, a.stores[0]);
    const cursorAt = (at: string): string => Buffer.from(JSON.stringify([at, '1']), 'utf8').toString('base64url');

    // Act
    const february30 = await rejectionOf(kit.codOrders({ after: cursorAt('2026-02-30T00:00:00.000000Z') }));
    const year0000 = await rejectionOf(kit.codOrders({ after: cursorAt('0000-01-01T00:00:00.000000Z') }));

    // Assert
    for (const rejection of [february30, year0000]) {
      expect(rejection.codes).toEqual([USER_INPUT_ERROR]);
      expect(rejection.text).not.toMatch(DRIVER_TEXT);
    }
  });
});

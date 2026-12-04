import { RequestTenantScope } from '@cod/plugin-tenancy';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderProjector } from '../../infrastructure/cod-order.projector';
import { projectionKit, type SeededOrder, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 966;
const CONFIRMED_AT = new Date('2026-12-04T09:00:00.000Z');
const LATER = new Date('2026-12-04T10:00:00.000Z');
/** Opposite move pairs run at once; enough to interleave their counter locks within the test pool. */
const RACING_PAIRS = 4;

class RolledBack extends Error {}

/** The projector order-ops writes `cod_order` and the status counts through (D4100, D4109), on a real Postgres. */
describe('cod order projector', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-projector');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const projector = (): CodOrderProjector => server.app.get(CodOrderProjector);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 20_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('moves the status, its times, the optional fields and one count between the status rows', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const order = await kit.seedOrder(a, store);
    const before = {
      pending: await kit.countOf(a, store, 'Pending'),
      confirmed: await kit.countOf(a, store, 'Confirmed'),
    };

    // Act
    const outcome = await projector().project(await kit.scopeOf(a), storesOf(a), {
      orderId: order.orderId,
      to: 'Confirmed',
      at: CONFIRMED_AT,
      confirmedAt: CONFIRMED_AT,
      customStatusId: '77',
    });

    // Assert
    expect(outcome).toEqual({
      kind: 'projected',
      codOrderId: order.id,
      storeId: store.id,
      from: 'Pending',
      statusChanged: true,
      firstConfirm: true,
    });
    expect(await kit.rowOf(order.id)).toMatchObject({
      status: 'Confirmed',
      statusSince: CONFIRMED_AT,
      lastStatusAt: CONFIRMED_AT,
      confirmedAt: CONFIRMED_AT,
      customStatusId: '77',
    });
    expect(await kit.countOf(a, store, 'Pending')).toBe(before.pending - 1);
    expect(await kit.countOf(a, store, 'Confirmed')).toBe(before.confirmed + 1);
  });

  it('changes nothing on a repeated projection, and keeps the first confirm time', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const order = await kit.seedOrder(a, store);
    const scope = await kit.scopeOf(a);
    const change = { orderId: order.orderId, to: 'Confirmed' as const, at: CONFIRMED_AT, confirmedAt: CONFIRMED_AT };
    await projector().project(scope, storesOf(a), change);
    const counts = {
      pending: await kit.countOf(a, store, 'Pending'),
      confirmed: await kit.countOf(a, store, 'Confirmed'),
    };

    // Act
    const again = await projector().project(scope, storesOf(a), { ...change, at: LATER, confirmedAt: LATER });

    // Assert
    expect(again).toMatchObject({ kind: 'projected', from: 'Confirmed', statusChanged: false, firstConfirm: false });
    expect(await kit.rowOf(order.id)).toMatchObject({ statusSince: CONFIRMED_AT, confirmedAt: CONFIRMED_AT });
    expect(await kit.countOf(a, store, 'Pending')).toBe(counts.pending);
    expect(await kit.countOf(a, store, 'Confirmed')).toBe(counts.confirmed);
  });

  it('records a cancel and clears it on a restore', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[1]);
    const scope = await kit.scopeOf(a);
    const cancel = { reasonId: '88', note: 'no answer', source: 'staff' as const };

    // Act
    await projector().project(scope, storesOf(a), {
      orderId: order.orderId,
      to: 'Cancelled',
      at: CONFIRMED_AT,
      cancel,
    });
    const cancelled = await kit.rowOf(order.id);
    await projector().project(scope, storesOf(a), { orderId: order.orderId, to: 'Pending', at: LATER, cancel: null });

    // Assert
    expect(cancelled).toMatchObject({
      status: 'Cancelled',
      cancelReasonId: '88',
      cancelNote: 'no answer',
      cancelSource: 'staff',
    });
    expect(await kit.rowOf(order.id)).toMatchObject({
      status: 'Pending',
      cancelReasonId: null,
      cancelNote: null,
      cancelSource: null,
    });
  });

  it('finds no order of another business or an unknown one, and changes nothing', async () => {
    // Arrange
    const { a, b } = fixtures;
    const foreign = await kit.seedOrder(b, b.stores[0]);
    const counts = await kit.countOf(b, b.stores[0], 'Pending');

    // Act
    const crossed = await projector().project(await kit.scopeOf(a), storesOf(a, b), {
      orderId: foreign.orderId,
      to: 'Confirmed',
      at: LATER,
    });
    const unknown = await projector().project(await kit.scopeOf(a), storesOf(a), {
      orderId: '999999',
      to: 'Confirmed',
      at: LATER,
    });

    // Assert
    expect([crossed, unknown]).toEqual([{ kind: 'not-found' }, { kind: 'not-found' }]);
    expect(await kit.rowOf(foreign.id)).toMatchObject({ status: 'Pending', confirmedAt: null });
    expect(await kit.countOf(b, b.stores[0], 'Pending')).toBe(counts);
  });

  it("finds no order of the business's other store for a member limited to one store, and changes nothing", async () => {
    // Arrange
    const { a } = fixtures;
    const [reached, other] = [a.stores[0], a.stores[1]];
    const hidden = await kit.seedOrder(a, other);
    const scope = await kit.scopeOf(a);
    const pending = await kit.countOf(a, other, 'Pending');

    // Act
    const crossed = await projector().project(scope, [reached.id], {
      orderId: hidden.orderId,
      to: 'Confirmed',
      at: LATER,
    });
    const noStores = await projector().project(scope, [], { orderId: hidden.orderId, to: 'Confirmed', at: LATER });

    // Assert
    expect([crossed, noStores]).toEqual([{ kind: 'not-found' }, { kind: 'not-found' }]);
    expect(await kit.rowOf(hidden.id)).toMatchObject({ status: 'Pending', statusSince: new Date('2026-01-01Z') });
    expect(await kit.countOf(a, other, 'Pending')).toBe(pending);
  });

  it('moves exactly one count when two projections of one order race', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const order = await kit.seedOrder(a, store);
    const scope = await kit.scopeOf(a);
    const change = { orderId: order.orderId, to: 'Confirmed' as const, at: LATER };
    const before = {
      pending: await kit.countOf(a, store, 'Pending'),
      confirmed: await kit.countOf(a, store, 'Confirmed'),
    };

    // Act
    const outcomes = await Promise.all([
      projector().project(scope, storesOf(a), change),
      projector().project(scope, storesOf(a), change),
    ]);

    // Assert
    const changed = outcomes.map((outcome) => outcome.kind === 'projected' && outcome.statusChanged);
    expect([...changed].sort()).toEqual([false, true]);
    expect(await kit.countOf(a, store, 'Pending')).toBe(before.pending - 1);
    expect(await kit.countOf(a, store, 'Confirmed')).toBe(before.confirmed + 1);
  });

  it('runs opposite moves of one store side by side without a deadlock', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[0];
    const pairs: { up: SeededOrder; down: SeededOrder }[] = [];
    for (let i = 0; i < RACING_PAIRS; i += 1) {
      pairs.push({ up: await kit.seedOrder(a, store), down: await kit.seedOrder(a, store, { status: 'Confirmed' }) });
    }
    const scope = await kit.scopeOf(a);
    const before = {
      pending: await kit.countOf(a, store, 'Pending'),
      confirmed: await kit.countOf(a, store, 'Confirmed'),
    };

    // Act
    const moves = pairs.flatMap(({ up, down }) => [
      projector().project(scope, storesOf(a), { orderId: up.orderId, to: 'Confirmed', at: LATER }),
      projector().project(scope, storesOf(a), { orderId: down.orderId, to: 'Pending', at: LATER }),
    ]);
    const settled = await Promise.allSettled(moves);

    // Assert: every move committed, and the two counts end where they began
    expect(settled.filter((result) => result.status === 'rejected')).toEqual([]);
    expect(await kit.countOf(a, store, 'Pending')).toBe(before.pending);
    expect(await kit.countOf(a, store, 'Confirmed')).toBe(before.confirmed);
  });

  it('leaves a zero or absent count at zero when an order moves out of it, and still counts it in', async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[1];
    const atZero = await kit.seedOrder(a, store, { status: 'Returned' });
    const absent = await kit.seedOrder(a, store, { status: 'PartiallyDelivered' });
    const counter = `"businessId" = $1 AND "storeId" = $2 AND "status" = $3`;
    await kit.sql(`UPDATE order_counter SET "count" = 0 WHERE ${counter}`, [a.businessId, store.id, 'Returned']);
    await kit.sql(`DELETE FROM order_counter WHERE ${counter}`, [a.businessId, store.id, 'PartiallyDelivered']);
    const scope = await kit.scopeOf(a);
    const delivered = await kit.countOf(a, store, 'Delivered');

    // Act
    await projector().project(scope, storesOf(a), { orderId: atZero.orderId, to: 'Delivered', at: LATER });
    await projector().project(scope, storesOf(a), { orderId: absent.orderId, to: 'Delivered', at: LATER });

    // Assert
    expect(await kit.countOf(a, store, 'Returned')).toBe(0);
    expect(await kit.countOf(a, store, 'PartiallyDelivered')).toBe(0);
    expect(await kit.countOf(a, store, 'Delivered')).toBe(delivered + 2);
  });

  it("writes in the caller's transaction: a rollback leaves the row and the counts as they were", async () => {
    // Arrange
    const { a } = fixtures;
    const store = a.stores[1];
    const order = await kit.seedOrder(a, store);
    const scope = await kit.scopeOf(a);
    const pending = await kit.countOf(a, store, 'Pending');

    // Act
    const run = server.app.get(TransactionalConnection).withTransaction(scope.ctx, async (ctx) => {
      await projector().project(new RequestTenantScope(ctx, scope.businessId), storesOf(a), {
        orderId: order.orderId,
        to: 'Scheduled',
        at: LATER,
        scheduledAt: LATER,
      });
      throw new RolledBack();
    });

    // Assert
    await expect(run).rejects.toBeInstanceOf(RolledBack);
    expect(await kit.rowOf(order.id)).toMatchObject({ status: 'Pending', scheduledAt: null });
    expect(await kit.countOf(a, store, 'Pending')).toBe(pending);
  });

  it('resolves a store channel to its business and store, and an unknown channel to nothing', async () => {
    // Arrange
    const { b } = fixtures;
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });

    // Act
    const scope = await projector().scopeOfOrderChannel(ctx, await kit.channelOf(b.stores[1]));
    const unknown = await projector().scopeOfOrderChannel(ctx, 999_999);

    // Assert
    expect(scope).toEqual({ businessId: b.businessId, storeId: b.stores[1].id });
    expect(unknown).toBeNull();
  });
});

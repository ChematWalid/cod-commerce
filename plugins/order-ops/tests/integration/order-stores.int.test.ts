import { PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NewOrderEvent } from '../../domain/ports/order-event-store.port';
import { TypeOrmOrderCommentStore } from '../../infrastructure/order-comment.repository';
import { TypeOrmOrderEventStore } from '../../infrastructure/order-event.repository';
import { BUSINESS_A, BUSINESS_B, orderOpsTestEnvironment, sqlStateOf } from './order-ops-kit';

const BOOT_TIMEOUT_MS = 120_000;
const CHECK_VIOLATION = '23514';
const STORE_A = '8101';
const STORE_B = '8102';
/** Business A's second store, to prove the store filter keeps a member limited to store A out. */
const STORE_A2 = '8103';
/** One order id both businesses claim, to prove the business filter alone keeps them apart. */
const ORDER = '9101';
const ORDER_2 = '9102';
const LIMIT = { limit: 50 };

const comment = (storeId: string, body: string, createdAt: Date) => ({
  storeId,
  codOrderId: ORDER,
  authorId: 1,
  body,
  createdAt,
});

const statusEvent = (storeId: string, occurredAt: Date): NewOrderEvent => ({
  storeId,
  codOrderId: ORDER,
  kind: 'status',
  from: 'Pending',
  to: 'Confirmed',
  actorId: 1,
  actorKind: 'staff',
  payload: { cancelReasonId: null },
  occurredAt,
});

/** The per-order tables on a real Postgres: comments, the partitioned timeline and two-business isolation. */
describe('order-ops order stores', () => {
  const { server } = orderOpsTestEnvironment(965);
  const comments = (): TypeOrmOrderCommentStore => server.app.get(TypeOrmOrderCommentStore);
  const events = (): TypeOrmOrderEventStore => server.app.get(TypeOrmOrderEventStore);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it("lists an order's live comments oldest first, and only the scope's business's", async () => {
    // Arrange
    const later = await comments().insert(BUSINESS_A, comment(STORE_A, 'later', new Date('2026-12-02T10:00:00Z')));
    const earlier = await comments().insert(BUSINESS_A, comment(STORE_A, 'earlier', new Date('2026-12-01T10:00:00Z')));
    await comments().insert(BUSINESS_B, comment(STORE_B, 'foreign', new Date('2026-12-01T09:00:00Z')));

    // Act
    const listed = await comments().list(BUSINESS_A, [STORE_A], ORDER);

    // Assert
    expect(listed.map((row) => row.id)).toEqual([earlier, later]);
    expect(listed[0]).toMatchObject({ storeId: STORE_A, authorId: 1, body: 'earlier' });
  });

  it("soft-deletes a comment once, never another business's", async () => {
    // Arrange
    const own = await comments().insert(BUSINESS_A, comment(STORE_A, 'own', new Date()));
    const foreign = await comments().insert(BUSINESS_B, comment(STORE_B, 'kept', new Date()));

    // Act
    const deleted = await comments().softDelete(
      BUSINESS_A,
      [STORE_A, STORE_B],
      { codOrderId: ORDER, id: own },
      new Date(),
    );
    const again = await comments().softDelete(
      BUSINESS_A,
      [STORE_A, STORE_B],
      { codOrderId: ORDER, id: own },
      new Date(),
    );
    const foreignDeleted = await comments().softDelete(
      BUSINESS_A,
      [STORE_A, STORE_B],
      { codOrderId: ORDER, id: foreign },
      new Date(),
    );

    // Assert
    expect([deleted, again, foreignDeleted]).toEqual([true, false, false]);
    expect((await comments().list(BUSINESS_A, [STORE_A], ORDER)).map((row) => row.id)).not.toContain(own);
    expect((await comments().list(BUSINESS_B, [STORE_B], ORDER)).map((row) => row.id)).toContain(foreign);
  });

  it("appends timeline rows into this month's partition and lists only the business's, oldest first", async () => {
    // Arrange
    // Later rather than earlier: the maintenance makes this month and the next ones, never the last.
    const now = new Date();
    const later = new Date(now.getTime() + 60_000);
    await events().append(BUSINESS_A, statusEvent(STORE_A, later));
    await events().append(BUSINESS_A, { ...statusEvent(STORE_A, now), from: null, to: null, kind: 'comment' });
    await events().append(BUSINESS_B, statusEvent(STORE_B, later));

    // Act
    const listed = await events().listOf(BUSINESS_A, [STORE_A, STORE_B], ORDER, LIMIT);
    const latest = await events().listOf(BUSINESS_A, [STORE_A, STORE_B], ORDER, { limit: 1 });
    const statuses = await events().listOf(BUSINESS_A, [STORE_A, STORE_B], ORDER, { ...LIMIT, kind: 'status' });

    // Assert
    expect(listed.map((row) => row.kind)).toEqual(['comment', 'status']);
    expect(latest.map((row) => row.kind)).toEqual(['status']);
    expect(statuses.map((row) => row.kind)).toEqual(['status']);
    expect(listed[1]).toMatchObject({
      storeId: STORE_A,
      from: 'Pending',
      to: 'Confirmed',
      actorKind: 'staff',
      payload: { cancelReasonId: null },
      occurredAt: later,
    });
  });

  it("keeps a business's other store out: no comment listed or deleted, no timeline row listed", async () => {
    // Arrange: one order of the business's store A2, read by a member limited to store A
    const at = new Date();
    const hidden = await comments().insert(BUSINESS_A, {
      ...comment(STORE_A2, 'other store', at),
      codOrderId: ORDER_2,
    });
    await events().append(BUSINESS_A, { ...statusEvent(STORE_A2, at), codOrderId: ORDER_2 });

    // Act
    const listed = await comments().list(BUSINESS_A, [STORE_A], ORDER_2);
    const deleted = await comments().softDelete(BUSINESS_A, [STORE_A], { codOrderId: ORDER_2, id: hidden }, at);
    const timeline = await events().listOf(BUSINESS_A, [STORE_A], ORDER_2, LIMIT);
    const counted = await comments().countOf(BUSINESS_A, [STORE_A], ORDER_2);
    const none = await events().listOf(BUSINESS_A, [], ORDER_2, LIMIT);

    // Assert: hidden and untouched, and still there for a member of store A2
    expect([listed, deleted, timeline, none, counted]).toEqual([[], false, [], [], 0]);
    expect((await comments().list(BUSINESS_A, [STORE_A2], ORDER_2)).map((row) => row.id)).toEqual([hidden]);
    expect(await events().listOf(BUSINESS_A, [STORE_A2], ORDER_2, LIMIT)).toHaveLength(1);
    expect(await comments().countOf(BUSINESS_A, [STORE_A2], ORDER_2)).toBe(1);
  });

  it('refuses a comment or timeline row without a store', async () => {
    // Arrange
    const sql = (statement: string): Promise<unknown> =>
      server.app.get(TransactionalConnection).rawConnection.query(statement);

    // Act
    const states = await Promise.all([
      sqlStateOf(
        sql(`INSERT INTO order_comment ("id","businessId","codOrderId","authorId","body","createdAt")
             VALUES (1, 7101, 1, 1, 'x', now())`),
      ),
      sqlStateOf(
        sql(`INSERT INTO order_event ("businessId","occurredAt","id","codOrderId","kind","actorKind")
             VALUES (7101, now(), 1, 1, 'status', 'staff')`),
      ),
    ]);

    // Assert
    expect(states).toEqual([CHECK_VIOLATION, CHECK_VIOLATION]);
  });
});

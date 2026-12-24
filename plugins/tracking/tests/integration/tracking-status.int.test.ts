import { TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R, type TrackingStatus } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { ApplyParcelEventService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

const suite = dispatchSuite(981, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

describe('moving a parcel by hand (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  // `neither` stands for a carrier the merchant updates by hand; `finds` for one that reports by itself.
  beforeAll(() => {
    Object.assign(fakes.neither.capabilities, { manualStatus: true });
  });

  const dispatched = async (kind: 'neither' | 'finds' = 'neither') => {
    const made = await aParcel(kind, answering({ awaitingValidation: false }));
    await kit.run(made.parcelId);
    await kit.api().asOwner(suite.fixtures.a);
    return made;
  };
  const call = (method: 'PATCH' | 'POST', route: string, id: string, body: object = {}) =>
    kit.api().rest(method, pathOf(route, id), body);
  const update = (id: string, trackingStatus: string) => call('PATCH', R.parcel, id, { trackingStatus });
  const historyOf = (parcelId: string) =>
    kit.api().sql('SELECT status, source FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [parcelId]);

  it('moves the stage once however often it is asked', async () => {
    // Arrange
    const { order, parcelId } = await dispatched();

    // Act
    const first = await update(order.codOrderId, 'in-transit');
    const again = await update(order.codOrderId, 'in-transit');

    // Assert
    expect([first.status, again.status]).toEqual([200, 200]);
    expect(first.body).toMatchObject({ trackingStatus: 'in-transit' });
    expect(await historyOf(parcelId)).toEqual([{ status: 'in-transit', source: 'staff' }]);
  });

  it.each([
    ['deliver', R.deliver, 'Delivered', 'delivered'],
    ['return', R.return, 'Returned', 'returned'],
  ] as const)(
    '%s ends the parcel and moves the order, and then refuses every change',
    async (_name, route, to, stage) => {
      // Arrange
      const { order, parcelId } = await dispatched();

      // Act
      const done = await call('POST', route, order.codOrderId);
      const again = await call('POST', route, order.codOrderId);
      const after = await update(order.codOrderId, 'in-desk');

      // Assert
      expect(done.status).toBe(201);
      expect([again, after].map(({ status, body }) => [status, body['code']])).toEqual([
        [409, C.PARCEL_FINISHED],
        [409, C.PARCEL_FINISHED],
      ]);
      expect(await kit.orderRowOf(order)).toMatchObject({ status: to, trackingStatus: stage });
      expect(await historyOf(parcelId)).toHaveLength(1);
    },
  );

  it('refuses a parcel its carrier reports, and a final stage sent as an update', async () => {
    // Arrange
    const reported = await dispatched('finds');
    const manual = await dispatched();

    // Act
    const byCarrier = await update(reported.order.codOrderId, 'in-transit');
    const final = await update(manual.order.codOrderId, 'delivered');

    // Assert
    expect([byCarrier.status, byCarrier.body['code']]).toEqual([422, C.NOT_MANUAL_CARRIER]);
    expect([final.status, final.body['code']]).toEqual([422, C.INVALID_INPUT]);
  });

  it("finds none of business A's parcels for business B, and changes nothing", async () => {
    // Arrange
    const { order, parcelId } = await dispatched();
    await kit.api().asOwner(suite.fixtures.b);

    // Act
    const answers = [
      await update(order.codOrderId, 'in-transit'),
      await call('POST', R.deliver, order.codOrderId),
      await call('POST', R.return, order.codOrderId),
    ];

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
    expect(await historyOf(parcelId)).toEqual([]);
  });

  it("asks each route for its own permission, on the parcel's store", async () => {
    // Arrange
    const { order } = await dispatched();
    await kit
      .api()
      .asMember(suite.fixtures.a, [
        'orders.view',
        'orders.view-all',
        'tracking.view',
        'tracking.view-all',
        'tracking.update',
      ]);

    // Act
    const deliver = await call('POST', R.deliver, order.codOrderId);
    const moved = await update(order.codOrderId, 'in-transit');
    await kit.api().asMember(suite.fixtures.a, ['orders.view', 'tracking.view', 'tracking.update']);
    const unassigned = await update(order.codOrderId, 'in-desk');

    // Assert
    expect([deliver.status, moved.status, unassigned.status]).toEqual([403, 200, 404]);
  });

  describe('once the carrier refuses the login (D5126)', () => {
    const setLogin = (accountId: string, status: 'active' | 'auth_failed') =>
      kit.api().sql('UPDATE carrier_account SET status = $2 WHERE id = $1', [accountId, status]);
    const codeOf = ({ status, body }: Awaited<ReturnType<typeof call>>) => [status, body['code']];
    /** What the carrier says of the parcel, as its webhook or the poll brings it. */
    const report = async (parcelId: string, status: TrackingStatus, eventKey: string) =>
      suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(suite.fixtures.a), {
        ...{ parcelId, eventKey, status, rawStatus: `carrier-${status}`, occurredAt: new Date() },
        source: 'carrier',
      });
    /** Everything that says where the goods and the money are. */
    const booksOf = async ({ order }: Awaited<ReturnType<typeof dispatched>>) => ({
      order: ((row) => [row['status'], row['trackingStatus'], row['deliveredAt'], row['returnedAt']])(
        await kit.orderRowOf(order),
      ),
      stock: await kit.stockIn(),
      movements: (await kit.movementsOf(order)).length,
      payments: await kit.api().sql('SELECT state, amount FROM payment WHERE "orderId" = $1', [order.orderId]),
    });

    it('lets a member say how the parcel ended, by name, and nothing else', async () => {
      // Arrange
      const { order, parcelId, accountId } = await dispatched('finds');
      const id = order.codOrderId;
      const detail = async () => (await kit.api().rest('GET', pathOf(R.parcel, id))).body;
      const working = [await call('POST', R.deliver, id), await call('POST', R.return, id)];
      const before = await detail();
      await setLogin(accountId, 'auth_failed');

      // Act
      const after = await detail();
      const moved = await update(id, 'in-transit');
      await kit.api().asOwner(suite.fixtures.b);
      const foreign = [await call('POST', R.deliver, id), await call('POST', R.return, id)];
      await kit.api().asOwner(suite.fixtures.a);
      const delivered = await call('POST', R.deliver, id);

      // Assert
      expect(working.map(codeOf)).toEqual([
        [422, C.NOT_MANUAL_CARRIER],
        [422, C.NOT_MANUAL_CARRIER],
      ]);
      expect(before).toMatchObject({ canDeliver: false, canReturn: false, loginRefused: false });
      expect(after).toMatchObject({ canDeliver: true, canReturn: true, canUpdateStatus: false, loginRefused: true });
      expect(codeOf(moved)).toEqual([422, C.NOT_MANUAL_CARRIER]);
      expect(foreign.map(({ status }) => status)).toEqual([404, 404]);
      expect(delivered.status).toBe(201);
      expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
      const rows = await kit
        .api()
        .sql('SELECT status, source, "actorId" FROM parcel_event WHERE "parcelId" = $1', [parcelId]);
      expect(rows).toEqual([{ status: 'delivered', source: 'staff', actorId: expect.anything() as unknown }]);
    });

    it.each([
      [R.deliver, 'delivered', 'returned'],
      [R.return, 'returned', 'delivered'],
    ] as const)(
      '%s, then the carrier says otherwise: a warning, and no stock or money moves again',
      async (route, said, reported) => {
        // Arrange
        const made = await dispatched('finds');
        await setLogin(made.accountId, 'auth_failed');
        const done = await call('POST', route, made.order.codOrderId);
        await setLogin(made.accountId, 'active');
        const books = await booksOf(made);
        const card = async () =>
          ((await kit.api().rest('GET', `/orders/${made.order.codOrderId}/parcel`)).body as { parcel: object }).parcel;

        // Act
        const agreed = await report(made.parcelId, said, 'same');
        const quiet = await card();
        const heard = [await report(made.parcelId, reported, 'one'), await report(made.parcelId, reported, 'one')];
        const warned = await card();
        const corrected = await report(made.parcelId, said, 'corrected');

        // Assert
        expect(done.status).toBe(201);
        expect([agreed, ...heard]).toEqual(['after-terminal', 'after-terminal', 'duplicate']);
        expect(quiet).toMatchObject({ orderDisagrees: false });
        expect(warned).toMatchObject({ orderDisagrees: true, trackingStatus: said });
        expect([corrected, await card()]).toMatchObject(['after-terminal', { orderDisagrees: false }]);
        expect(await booksOf(made)).toEqual(books);
        expect(await historyOf(made.parcelId)).toEqual([
          { status: said, source: 'staff' },
          { status: reported, source: 'carrier' },
          { status: said, source: 'carrier' },
        ]);
      },
    );

    it("reads the login under the order's lock, not when the member asked", async () => {
      // Arrange: the credentials are saved again while the request waits for the order
      const { order, parcelId, accountId } = await dispatched('finds');
      await setLogin(accountId, 'auth_failed');
      const runner = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      await runner.startTransaction();
      await runner.query('SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE', [order.orderId]);

      // Act
      const asking = call('POST', R.deliver, order.codOrderId);
      await vi.waitFor(
        async () => {
          const waiting = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
          expect(await kit.api().sql(waiting)).toHaveLength(1);
        },
        { timeout: 10_000 },
      );
      await setLogin(accountId, 'active');
      await runner.commitTransaction();
      await runner.release();

      // Assert
      expect(codeOf(await asking)).toEqual([422, C.NOT_MANUAL_CARRIER]);
      expect(await historyOf(parcelId)).toEqual([]);
    });
  });
});

import { TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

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
});

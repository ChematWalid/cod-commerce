import { CodOrderTrackingWriter } from '@cod/plugin-order-intake';
import {
  CarrierNoAnswerError,
  PARCEL_ACTION_ERROR_CODES,
  TRACKING_ACTION_CODES as A,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
} from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';
import { type ActionCarrier, trackingActionsKit } from './parcel-actions-kit';

const suite = dispatchSuite(976, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const dispatching = dispatchKit(suite);
const kit = { ...dispatching, ...trackingActionsKit(suite, dispatching) };

const NOTHING_TRACKED = {
  trackingNumber: null,
  dispatchedAt: null,
  trackingStatus: null,
  rawTrackingStatus: null,
  trackingStatusSince: null,
  lateSince: null,
  hasCourierNotes: false,
};

/** Asks for the undispatch and, for a carrier on the network, runs its job. */
async function undispatched(kind: ActionCarrier, { id, parcelId }: { id: string; parcelId: string }) {
  const { results } = await kit.asked('undispatch', id);
  if (kind === 'finds') await kit.run(parcelId);
  return results;
}

/** The units the order holds and has sold, from the ledger. */
const unitsOf = async (order: ConfirmedOrder) => {
  const moves = await kit.movementsOf(order);
  const sum = (...types: string[]) =>
    moves.filter(({ type }) => types.includes(type)).reduce((units, { quantity }) => units + quantity, 0);
  return { sold: 0 - sum('SALE', 'CANCELLATION'), moves: moves.length };
};

describe('undispatching a parcel (P5.S2)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('keeps the order Shipped until the carrier agrees, then Confirmed once with its units held once', async () => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched();
    const shipped = await kit.stockIn();

    // Act
    const { batchId, results } = await kit.asked('undispatch', id);
    const waiting = await kit.orderRowOf(order);
    await kit.run(parcelId);
    const { moves } = await unitsOf(order);
    await kit.run(parcelId);

    // Assert
    expect(results).toEqual([{ id, status: 'open' }]);
    expect(waiting).toMatchObject({ status: 'Shipped', trackingStatus: 'to-desk' });
    expect((await kit.poll(batchId)).body).toEqual({ batchId, results: [{ id, status: 'done' }] });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
    expect(await kit.rowOf(parcelId)).toMatchObject({
      state: 'undispatched',
      undispatchedAt: expect.any(Date) as Date,
    });
    expect(await kit.stockIn()).toEqual({ onHand: shipped.onHand + 1, allocated: shipped.allocated + 1 });
    expect(await unitsOf(order)).toEqual({ sold: 0, moves });
    expect(kit.carrier.asked).toEqual(['cancel']);
    const { requestedById } = await kit.actionOf(parcelId);
    const [last] = await kit
      .api()
      .sql('SELECT "actorKind", "actorId"::text FROM order_event WHERE "codOrderId" = $1 ORDER BY id DESC LIMIT 1', [
        id,
      ]);
    expect(last).toEqual({ actorKind: 'staff', actorId: requestedById });
  });

  it('settles in the request for a carrier with no network, asking nobody', async () => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched('idempotent');

    // Act
    const answer = await kit.asked('undispatch', id);

    // Assert
    expect(answer).toEqual({ batchId: null, results: [{ id, status: 'done' }] });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
    expect(await kit.actionsOf(parcelId)).toEqual([]);
    expect(kit.carrier.asked).toEqual([]);
  });

  it('refuses every other change while it is open, and allows them once the carrier refused', async () => {
    // Arrange
    const { id, order, parcelId, accountId } = await kit.dispatched();
    kit.carrier.cancel = () => Promise.resolve(false);
    const { batchId } = await kit.asked('undispatch', id);
    const patch = () => kit.api().rest('PATCH', pathOf(R.parcel, id), { trackingStatus: 'in-desk' });

    // Act
    const again = await kit.asked('undispatch', id);
    const busy = [
      await patch(),
      await kit.api().rest('POST', pathOf(R.deliver, id), {}),
      await kit.api().rest('POST', pathOf(R.return, id), {}),
    ];
    await kit.dispatch({ ids: [id], agentId: accountId });
    const parcels = await kit.api().sql('SELECT id FROM parcel WHERE "codOrderId" = $1', [id]);
    await kit.run(parcelId);
    const refused = await kit.poll(batchId);
    const after = await patch();

    // Assert
    expect(again).toEqual({ batchId: null, results: [{ id, status: 'failed', code: C.PARCEL_BUSY }] });
    expect(busy.map(({ status, body }) => [status, body['code']])).toEqual(
      Array.from({ length: 3 }, () => [409, C.PARCEL_BUSY]),
    );
    // A dispatch answers the live parcel and opens no other.
    expect(parcels).toEqual([{ id: parcelId }]);
    expect(refused.body['results']).toEqual([{ id, status: 'refused', code: A.CARRIER_REFUSED_CANCEL }]);
    expect(after.status).toBe(200);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped', trackingStatus: 'in-desk' });
  });

  it('opens one cancel when two members ask at once', async () => {
    // Arrange
    const { id, parcelId } = await kit.dispatched();

    // Act
    const answers = await Promise.all([kit.asked('undispatch', id), kit.asked('undispatch', id)]);

    // Assert
    expect(answers.flatMap(({ results }) => results.map(({ status }) => status)).sort()).toEqual(['failed', 'open']);
    expect(await kit.actionsOf(parcelId)).toHaveLength(1);
  });

  it.each(['delivered', 'returned'] as const)(
    'lets a "%s" heard during the cancel win over the carrier\'s yes (D5215)',
    async (status) => {
      // Arrange
      const { id, order, parcelId } = await kit.dispatched();
      kit.carrier.cancel = async () => {
        await kit.hear(parcelId, status);
        return true;
      };
      const { batchId } = await kit.asked('undispatch', id);

      // Act
      await kit.run(parcelId);

      // Assert
      expect((await kit.poll(batchId)).body['results']).toEqual([{ id, status: 'failed', code: C.PARCEL_FINISHED }]);
      expect(await kit.orderRowOf(order)).toMatchObject({
        status: status === 'delivered' ? 'Delivered' : 'Returned',
        trackingStatus: status,
      });
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    },
  );

  it('undispatches a parcel that moved on to the desk during the cancel, and does not ask for one already gone', async () => {
    // Arrange
    const moved = await kit.dispatched();
    const gone = await kit.dispatched();
    kit.carrier.cancel = async () => {
      await kit.hear(moved.parcelId, 'in-desk');
      return true;
    };
    await kit.asked('undispatch', moved.id, gone.id);
    await kit.hear(gone.parcelId, 'in-transit');

    // Act
    await kit.run(moved.parcelId);
    await kit.run(gone.parcelId);

    // Assert
    expect(await kit.orderRowOf(moved.order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
    expect(await kit.historyOf(moved.parcelId)).toEqual(['in-desk']);
    expect(await kit.actionOf(gone.parcelId)).toMatchObject({ status: 'failed', code: A.STAGE_NOT_ELIGIBLE });
    expect(await kit.orderRowOf(gone.order)).toMatchObject({ status: 'Shipped' });
    expect(kit.carrier.asked).toEqual(['cancel']);
  });

  it('is done by the next run when the first got no answer', async () => {
    // Arrange
    const { id, order, parcelId } = await kit.dispatched();
    kit.carrier.cancel = () => Promise.reject(new CarrierNoAnswerError());
    await kit.asked('undispatch', id);

    // Act
    await expect(kit.run(parcelId)).rejects.toThrow('no_answer');
    const between = await kit.orderRowOf(order);
    kit.carrier.cancel = () => Promise.resolve(true);
    await kit.expire(parcelId);
    await kit.run(parcelId);

    // Assert
    expect(between).toMatchObject({ status: 'Shipped' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
  });

  it('leaves the other orders of a bulk request done when one fails, and answers each', async () => {
    // Arrange
    const [first, second, late] = [
      await kit.dispatched('idempotent'),
      await kit.dispatched('idempotent'),
      await kit.dispatched('idempotent'),
    ];
    await kit.hear(late.parcelId, 'in-transit');
    vi.spyOn(suite.app.get(CodOrderTrackingWriter), 'clear').mockRejectedValueOnce(new Error('database away'));

    // Act
    const { results } = await kit.asked('undispatch', first.id, late.id, second.id, '1');

    // Assert
    expect(results).toEqual([
      { id: first.id, status: 'failed', code: PARCEL_ACTION_ERROR_CODES.SETTLE_FAILED },
      { id: late.id, status: 'failed', code: A.STAGE_NOT_ELIGIBLE },
      { id: second.id, status: 'done' },
      { id: '1', status: 'failed', code: C.NOT_FOUND },
    ]);
    expect(await kit.orderRowOf(first.order)).toMatchObject({ status: 'Shipped', trackingStatus: 'to-desk' });
    expect(await kit.rowOf(first.parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.orderRowOf(second.order)).toMatchObject({ status: 'Confirmed' });
  });

  it('lets the order go to the same account again, whose events reach only the new parcel', async () => {
    // Arrange
    const { id, order, parcelId, accountId } = await kit.dispatched();
    await undispatched('finds', { id, parcelId });

    // Act
    const { failures } = await kit.dispatch({ ids: [id], agentId: accountId });
    const again = kit.jobs[0]?.parcelId ?? '';
    await kit.dispatchParcel(again);
    const heard = [await kit.hear(parcelId, 'delivered'), await kit.hear(again, 'in-transit')];

    // Assert
    expect(failures).toEqual([]);
    expect(heard).toEqual(['inactive', 'applied']);
    const [before, after] = [await kit.rowOf(parcelId), await kit.rowOf(again)];
    expect(after['trackingNumber']).not.toBe(before['trackingNumber']);
    expect(await kit.orderRowOf(order)).toMatchObject({
      status: 'Shipped',
      trackingStatus: 'in-transit',
      trackingNumber: after['trackingNumber'],
    });
    expect((await unitsOf(order)).sold).toBe(1);
  });
});

/** What an admin did on Vendure's own screens while the carrier took the parcel. */
describe('undispatching a parcel whose order moved by hand', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each<[string, ActionCarrier, boolean]>([
    ['asked by the worker', 'finds', false],
    ['asked by the worker, its fulfilment cancelled too', 'finds', true],
    ['with no network', 'idempotent', false],
  ])('cancels at the carrier and leaves a Cancelled order and its stock alone (%s)', async (_case, kind, withIt) => {
    // Arrange
    const { order, parcelId } = await kit.acceptedThen(async (moved) => {
      if (withIt) await kit.moveFulfilment(moved, 'Cancelled');
      await kit.cancelOrder(moved);
    }, kind);
    const before = { stock: await kit.stockIn(), units: await unitsOf(order) };

    // Act
    const results = await undispatched(kind, { id: order.codOrderId, parcelId });

    // Assert
    expect(results).toMatchObject([{ status: kind === 'finds' ? 'open' : 'done' }]);
    expect(kit.carrier.asked).toEqual(kind === 'finds' ? ['cancel'] : []);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'undispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Cancelled', ...NOTHING_TRACKED });
    expect({ stock: await kit.stockIn(), units: await unitsOf(order) }).toEqual(before);
  });

  it.each<ActionCarrier>(['finds', 'idempotent'])(
    'gives a Confirmed order whose fulfilment was marked delivered its units back once (%s)',
    async (kind) => {
      // Arrange
      const { order, parcelId } = await kit.acceptedThen((moved) => kit.moveFulfilment(moved, 'Delivered'), kind);
      const { onHand, allocated } = await kit.stockIn();

      // Act
      await undispatched(kind, { id: order.codOrderId, parcelId });

      // Assert
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'undispatched' });
      expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', ...NOTHING_TRACKED });
      expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
      expect(await kit.stockIn()).toEqual({ onHand: onHand + 1, allocated: allocated + 1 });
    },
  );
});

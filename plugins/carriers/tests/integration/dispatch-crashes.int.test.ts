import { describe, expect, it } from 'vitest';
import type { DispatchFake } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { CRASH_POINTS, crashKit } from './dispatch-crash-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const suite = dispatchSuite(975);
const kit = dispatchKit(suite);

const { crashAt } = crashKit(suite, kit);

/** What a dispatched order must look like, once. */
async function expectDispatchedOnce(order: ConfirmedOrder, parcelId: string, kind: DispatchFake): Promise<void> {
  const parcel = await kit.rowOf(parcelId);
  const made = fakes[kind].parcels.filter(({ input }) => input.reference === parcel['reference']);
  expect(made).toHaveLength(1);
  expect(parcel).toMatchObject({ state: 'dispatched', trackingNumber: made[0]?.trackingNumber, claimedUntil: null });
  expect(await kit.eventsOf(order)).toMatchObject([{ payload: { parcelId, trackingNumber: made[0]?.trackingNumber } }]);
  expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Shipped', units: 1 }]);
  expect(await kit.movementsOf(order)).toEqual([
    { type: 'ALLOCATION', quantity: 1 },
    { type: 'SALE', quantity: -1 },
  ]);
  expect(await kit.orderRowOf(order)).toMatchObject({
    status: 'Shipped',
    trackingNumber: made[0]?.trackingNumber,
  });
}

describe('a worker that dies (B1, B2)', { timeout: TEST_TIMEOUT_MS }, () => {
  const kinds: readonly DispatchFake[] = ['finds', 'idempotent'];
  const crashes = CRASH_POINTS;

  it.each(crashes.flatMap((crash) => kinds.map((kind) => [crash, kind] as const)))(
    'goes on %s: the carrier that %s has one parcel, and the order goes out once',
    async (crash, kind) => {
      // Arrange
      const order = await kit.confirmed();
      const parcelId = await kit.parcel(order, await kit.account(kind));
      await crashAt(crash, parcelId);

      // Act: the queue runs the stalled job again at once, then the reconciler finds the parcel
      await kit.run(parcelId);
      const held = await kit.rowOf(parcelId);
      await kit.expire(parcelId);
      const queued = await kit.reconcile();
      await kit.run(parcelId);
      await kit.run(parcelId);

      // Assert
      expect(held).toMatchObject({ state: 'dispatching' });
      expect(held['claimedUntil']).not.toBeNull();
      expect(queued).toContain(parcelId);
      await expectDispatchedOnce(order, parcelId, kind);
    },
  );

  it.each(['after the lease', 'after the tracking number is saved'] as const)(
    'goes on %s with a carrier that can tell nothing',
    async (crash) => {
      // Arrange
      const order = await kit.confirmed();
      const parcelId = await kit.parcel(order, await kit.account('neither'));
      await crashAt(crash, parcelId);
      await kit.expire(parcelId);

      // Act
      await kit.run(parcelId);

      // Assert
      await expectDispatchedOnce(order, parcelId, 'neither');
    },
  );

  it.each([
    ['after callStartedAt', 0],
    ["after the carrier's yes", 1],
  ] as const)(
    'asks nothing more %s of a carrier that can tell nothing, and keeps the units off the shelf',
    async (crash, made) => {
      // Arrange
      const order = await kit.confirmed();
      const before = await kit.stockIn();
      const parcelId = await kit.parcel(order, await kit.account('neither'));
      const creates = fakes.neither.creates.length;
      await crashAt(crash, parcelId);
      await kit.expire(parcelId);

      // Act
      await kit.run(parcelId);

      // Assert
      const parcel = await kit.rowOf(parcelId);
      expect(parcel).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', claimedUntil: null });
      expect(parcel['callStartedAt']).not.toBeNull();
      expect(fakes.neither.creates).toHaveLength(creates + 1);
      expect(fakes.neither.parcels.filter(({ input }) => input.reference === parcel['reference'])).toHaveLength(made);
      expect(await kit.eventsOf(order)).toEqual([]);
      expect(await kit.stockIn()).toEqual({ onHand: before.onHand - 1, allocated: before.allocated - 1 });
    },
  );

  it('does nothing when the job runs again after the order went out', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, await kit.account('finds'));
    await kit.run(parcelId);

    // Act
    await kit.run(parcelId);

    // Assert
    await expectDispatchedOnce(order, parcelId, 'finds');
    await kit.expire(parcelId);
    expect(await kit.reconcile()).not.toContain(parcelId);
  });
});

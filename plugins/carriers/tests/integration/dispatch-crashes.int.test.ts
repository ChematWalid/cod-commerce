import { describe, expect, it, vi } from 'vitest';
import { CarrierHandover } from '../../application/carrier-handover';
import { CarrierCalls } from '../../application/carrier-calls';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { CarrierAccounts } from '../../index';
import type { DispatchFake } from '../fixtures/dispatching-carrier';
import { NO_HTTP } from '../fixtures/no-http';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const suite = dispatchSuite(975);
const kit = dispatchKit(suite);

/** A step of a process that died: it never comes back, so nothing after it runs, no `catch` and no `finally`. */
const died = (): Promise<never> => new Promise(() => undefined);

/** Where the worker dies: each is right after one commit (or, for the carrier's yes, right before the next). */
const CRASHES = {
  'after the lease': (reached: () => void) =>
    vi.spyOn(suite.app.get(CarrierHandover), 'run').mockImplementationOnce(() => (reached(), died())),
  'after callStartedAt': (reached: () => void) => dieInTheCall(reached, false),
  "after the carrier's yes": (reached: () => void) => dieInTheCall(reached, true),
  'after the tracking number is saved': (reached: () => void) =>
    vi.spyOn(suite.app.get(ParcelSettlement), 'ship').mockImplementationOnce(() => (reached(), died())),
} as const;
type Crash = keyof typeof CRASHES;

/** Runs the work up to the create, which reaches the carrier's books or not, and never comes back. */
function dieInTheCall(reached: () => void, made: boolean) {
  return vi.spyOn(suite.app.get(CarrierCalls), 'call').mockImplementationOnce(async (scope, accountId, work) => {
    const view = await suite.app.get(CarrierAccounts).forCall(scope, accountId);
    const adapter = Object.values(fakes).find(({ system }) => system === view?.system);
    if (view === null || adapter === undefined) throw new Error('the account has no fake');
    adapter.script.push((_input, make) => {
      if (made) make();
      reached();
      return died();
    });
    const { signal } = new AbortController();
    return work(adapter, view, { signal, http: NO_HTTP(signal) }) as never;
  });
}

/** One attempt that dies at `crash`. */
async function crashAt(crash: Crash, parcelId: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    CRASHES[crash](resolve);
    kit.run(parcelId).then(() => {
      reject(new Error('the attempt lived'));
    }, reject);
  });
}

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
  const crashes = Object.keys(CRASHES) as Crash[];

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
  ] as const)('asks nothing more %s of a carrier that can tell nothing', async (crash, made) => {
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
    expect(await kit.stockIn()).toEqual(before);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed' });
  });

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

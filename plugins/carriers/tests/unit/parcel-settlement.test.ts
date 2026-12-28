import { describe, expect, it } from 'vitest';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { DISPATCH_GIVE_UP_MS } from '../../domain/constants';
import type { ParcelPatch, ParcelRecord } from '../../domain/parcel';
import type { OrderFulfilments } from '../../domain/ports/dispatch-job.port';
import { SCOPE } from './accounts-world';

const NOW = new Date('2026-12-22T10:00:00Z');
const PARCEL = {
  id: '5',
  codOrderId: '1001',
  storeId: '11',
  state: 'dispatching',
  trackingNumber: null,
  fulfilmentId: '70',
  claimedUntil: null,
  callStartedAt: null,
} as unknown as ParcelRecord;

type Opening = Awaited<ReturnType<OrderFulfilments['open']>>;

/** A settlement of {@link PARCEL}, changed by `row`, whose order answers `opening`; `steps` is what it did. */
function settlementOf(
  opening: Opening | Error,
  row: Partial<ParcelRecord> = {},
  announced: { readonly heldIn: 'Confirmed' | null } = { heldIn: null },
  hasAccount = true,
) {
  const parcel = { ...PARCEL, ...row };
  const steps: string[] = [];
  const patches: ParcelPatch[] = [];
  const opened: [string | null, string | null][] = [];
  const step = (name: string): Promise<void> => (steps.push(name), Promise.resolve());
  const settlement = new ParcelSettlement({
    transactions: { run: (scope, work) => work(scope) },
    parcels: {
      find: () => Promise.resolve(parcel),
      lock: () => Promise.resolve(parcel),
      update: (_scope, _id, patch) => {
        patches.push(patch);
        if (patch.state === 'failed') steps.push('end');
        return Promise.resolve();
      },
      updateHeld: () => Promise.resolve(true),
      accept: () => Promise.resolve('saved'),
      ofOrders: () => Promise.resolve([parcel]),
      ofTracking: () => Promise.resolve([]),
    },
    accounts: { share: () => Promise.resolve(hasAccount) },
    fulfilments: {
      lock: () => step('lock'),
      open: (_scope, { trackingNumber, originId }) => {
        opened.push([trackingNumber, originId]);
        return opening instanceof Error ? Promise.reject(opening) : Promise.resolve(opening);
      },
      ship: (_scope, { fulfilmentId }) => step(`ship ${fulfilmentId}`),
      release: (_scope, { fulfilmentId }) => step(`release ${fulfilmentId}`),
    },
    origins: { originOf: (_scope, parcelId) => Promise.resolve(`origin of ${parcelId}`) },
    announcer: { dispatched: async () => (await step('announce'), announced) },
    now: () => NOW,
  });
  return { settlement, steps, patches, opened };
}

const PARTLY = { kind: 'refused', reason: 'partlyFulfilled' } as const;

describe('ParcelSettlement', () => {
  it('ends its parcel, then gives back the fulfilment it had opened, when a later claim is refused', async () => {
    // Arrange
    const { settlement, steps, patches } = settlementOf(PARTLY);

    // Act
    const claiming = await settlement.claim(SCOPE, '5');

    // Assert
    expect(claiming).toMatchObject({ kind: 'refused', reason: 'partlyFulfilled' });
    expect(steps).toEqual(['lock', 'end', 'release 70']);
    expect(patches).toMatchObject([{ state: 'failed', reason: 'partlyFulfilled' }]);
  });

  it('opens the order at the location its own parcel leaves from, at a claim as at a shipment', async () => {
    const { settlement, opened } = settlementOf({ kind: 'opened', fulfilmentId: '71' }, { trackingNumber: 'T-1' });

    await settlement.claim(SCOPE, '5');
    await settlement.ship(SCOPE, '5');

    expect(opened).toEqual([
      ['T-1', 'origin of 5'],
      ['T-1', 'origin of 5'],
    ]);
  });

  it('has nothing to give back when the first claim is refused', async () => {
    // Arrange
    const { settlement, steps } = settlementOf(PARTLY, { fulfilmentId: null });

    // Act
    await settlement.claim(SCOPE, '5');

    // Assert
    expect(steps).toEqual(['lock', 'end']);
  });

  it('ships under the fulfilment that is live now, when its own is no longer', async () => {
    // Arrange
    const { settlement, steps, patches } = settlementOf(
      { kind: 'opened', fulfilmentId: '71' },
      { trackingNumber: 'T-1' },
    );

    // Act
    await settlement.ship(SCOPE, '5');

    // Assert
    expect(steps).toEqual(['lock', 'ship 71', 'announce']);
    expect(patches).toMatchObject([{ state: 'dispatched', fulfilmentId: '71' }]);
  });

  it('still ends an accepted parcel whose order opens nothing any more', async () => {
    // Arrange
    const { settlement, steps, patches } = settlementOf(PARTLY, { trackingNumber: 'T-1' });

    // Act
    await settlement.ship(SCOPE, '5');

    // Assert
    expect(steps).toEqual(['lock', 'ship 70', 'announce']);
    expect(patches).toMatchObject([{ state: 'dispatched', fulfilmentId: '70' }]);
  });

  const OLD = { stateAt: new Date(NOW.getTime() - DISPATCH_GIVE_UP_MS), fulfilmentId: null };
  const BROKEN = new Error('synthetic');

  it('gives up an old parcel that was never sent, when its claim keeps failing (issue 627)', async () => {
    // Arrange
    const { settlement, patches } = settlementOf(BROKEN, OLD);
    await expect(settlement.claim(SCOPE, '5')).rejects.toThrow('synthetic');

    // Act
    const failed = await settlement.abandon(SCOPE, '5');

    // Assert
    expect(failed).toMatchObject({ reason: 'dispatchFailed' });
    expect(patches).toMatchObject([{ state: 'failed', reason: 'dispatchFailed', callStartedAt: null }]);
  });

  it('ends a parcel it gives up before it gives back its fulfilment', async () => {
    const { settlement, steps } = settlementOf(BROKEN, { ...OLD, fulfilmentId: '70' });

    await settlement.abandon(SCOPE, '5');

    expect(steps).toEqual(['lock', 'end', 'release 70']);
  });

  it.each<[string, Partial<ParcelRecord>]>([
    ['is young', { ...OLD, stateAt: new Date(NOW.getTime() - DISPATCH_GIVE_UP_MS + 1) }],
    ['may be at the carrier', { ...OLD, callStartedAt: NOW }],
    ['was accepted', { ...OLD, trackingNumber: 'T-1' }],
    ['is held by a job', { ...OLD, claimedUntil: new Date(NOW.getTime() + 1) }],
  ])('keeps a parcel that %s', async (_name, row) => {
    const { settlement, steps, patches } = settlementOf(BROKEN, row);

    const failed = await settlement.abandon(SCOPE, '5');

    expect({ failed, patches, released: steps.filter((step) => step.startsWith('release')) }).toEqual({
      failed: null,
      patches: [],
      released: [],
    });
  });

  const LOST = { state: 'failed', reference: 'r1', callStartedAt: NOW } as const;
  const FOUND = {
    trackingNumber: 'T-1',
    carrierParcelId: null,
    trackingStatus: 'to-desk',
  } as const;
  const CURRENT = { isOutdated: () => Promise.resolve(false), takesOutdated: false };
  const OUTDATED = { isOutdated: () => Promise.resolve(true), takesOutdated: false };

  it('takes over a parcel found at the carrier: number saved, mark cleared, order shipped (issue 662)', async () => {
    const { settlement, steps, patches, opened } = settlementOf({ kind: 'opened', fulfilmentId: '71' }, LOST);

    const shipped = await settlement.takeOver(SCOPE, '5', FOUND, CURRENT);

    expect(shipped).toEqual({ heldIn: null, outdated: false });
    expect(opened).toEqual([['T-1', 'origin of 5']]);
    expect(steps).toEqual(['lock', 'ship 71', 'announce']);
    expect(patches).toMatchObject([
      { trackingNumber: 'T-1', callStartedAt: null, reason: null },
      { state: 'dispatched', fulfilmentId: '71' },
    ]);
  });

  it('takes over nothing that is no longer unanswered', async () => {
    const { settlement, patches } = settlementOf(PARTLY, { ...LOST, callStartedAt: null });

    expect(await settlement.takeOver(SCOPE, '5', FOUND, CURRENT)).toBeNull();
    expect(patches).toEqual([]);
  });

  it('takes nothing over once the account is deleted', async () => {
    const { settlement, steps, patches } = settlementOf(PARTLY, LOST, { heldIn: null }, false);

    expect(await settlement.takeOver(SCOPE, '5', FOUND, CURRENT)).toBeNull();
    expect({ steps, patches }).toEqual({ steps: ['lock'], patches: [] });
  });

  it('judges the version with the order locked, and leaves an older one when told to', async () => {
    const { settlement, steps, patches } = settlementOf(PARTLY, LOST);
    const isOutdated = () => (steps.push('judge'), Promise.resolve(true));

    const taken = await settlement.takeOver(SCOPE, '5', FOUND, { isOutdated, takesOutdated: false });

    expect({ taken, steps, patches }).toEqual({ taken: 'leftOutdated', steps: ['lock', 'judge'], patches: [] });
  });

  it('records an older version it is told to take, marked for the member', async () => {
    const { settlement, patches } = settlementOf(PARTLY, LOST);

    await settlement.takeOver(SCOPE, '5', FOUND, { ...OUTDATED, takesOutdated: true });

    expect(patches[0]).toMatchObject({ reasonDetail: 'outdated' });
  });

  it('marks a parcel whose order could not follow it', async () => {
    const { settlement, patches } = settlementOf(PARTLY, LOST, { heldIn: 'Confirmed' });

    await settlement.takeOver(SCOPE, '5', FOUND, CURRENT);

    expect(patches.at(-1)).toEqual({ reasonDetail: 'orderNotShipped' });
  });
});

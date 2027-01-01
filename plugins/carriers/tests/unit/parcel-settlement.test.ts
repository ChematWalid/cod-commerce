import { describe, expect, it } from 'vitest';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { DISPATCH_GIVE_UP_MS } from '../../domain/constants';
import type { ParcelRecord } from '../../domain/parcel';
import { SCOPE } from './accounts-world';
import { NOW, type Opening, settlementWorld } from './settlement-world';

function settlementOf(opening: Opening | Error, row: Partial<ParcelRecord> = {}, others: Partial<ParcelRecord>[] = []) {
  const world = settlementWorld({ opening, parcels: [row, ...others] });
  return { ...world, settlement: new ParcelSettlement(world.parcelSteps) };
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

  const unanswered = (callStartedAt: Date | null) => () =>
    ({ reason: 'dispatchFailed', detail: null, callStartedAt }) as const;
  const IN_DOUBT = { id: '4', state: 'failed', reference: 'r0', callStartedAt: NOW } as const;

  it('keeps the units of a parcel the carrier may have off the shelf', async () => {
    const { settlement, steps, rows } = settlementOf(PARTLY);

    const failed = await settlement.fail(SCOPE, '5', null, unanswered(NOW));

    expect(failed).toMatchObject({ reason: 'carrierNoAnswer' });
    expect(steps).toEqual(['lock', 'end']);
    expect(rows.get('5')).toMatchObject({ state: 'failed', fulfilmentId: '70', callStartedAt: NOW });
  });

  it('releases nothing when a second attempt is refused while the first is in doubt', async () => {
    const { settlement, steps } = settlementOf(PARTLY, {}, [IN_DOUBT]);

    await settlement.fail(SCOPE, '5', null, unanswered(null));

    expect(steps).toEqual(['lock', 'end']);
  });

  it('releases the units a refused attempt opened when the one in doubt names other units', async () => {
    const { settlement, steps } = settlementOf(PARTLY, {}, [{ ...IN_DOUBT, fulfilmentId: '69' }]);

    await settlement.fail(SCOPE, '5', null, unanswered(null));

    expect(steps).toEqual(['lock', 'end', 'release 70']);
  });

  it('releases when the last attempt under the same reference is refused, since it answers for both', async () => {
    const { settlement, steps } = settlementOf(PARTLY, {}, [{ ...IN_DOUBT, reference: 'r1' }]);

    await settlement.fail(SCOPE, '5', null, unanswered(null));

    expect(steps).toEqual(['lock', 'end', 'release 70']);
  });

  it('releases what every parcel of the order opened once the last one ends', async () => {
    const settled = { ...IN_DOUBT, neverSentAt: NOW, neverSentBy: 'member', fulfilmentId: '69' } as const;
    const { settlement, steps } = settlementOf(PARTLY, {}, [settled]);

    await settlement.fail(SCOPE, '5', null, unanswered(null));

    expect(steps).toEqual(['lock', 'end', 'release 70', 'release 69']);
  });
});

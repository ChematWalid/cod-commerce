import { describe, expect, it } from 'vitest';
import { ParcelSettlement } from '../../application/parcel-settlement';
import { DISPATCH_GIVE_UP_MS, DISPATCH_WAIT_MS } from '../../domain/constants';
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

  it.each([
    ['whose carrier was never called', null, 1],
    ['its carrier may have', NOW, 0],
  ])('judges the units of a failed parcel %s', async (_which, callStartedAt, judged) => {
    const { settlement, neverLeft } = settlementOf(PARTLY);

    await settlement.fail(SCOPE, '5', null, () => ({ reason: 'carrierUnavailable', detail: null, callStartedAt }));

    expect(neverLeft).toHaveLength(judged);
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
    const failed = await settlement.endAfterError(SCOPE, '5');

    // Assert
    expect(failed).toMatchObject({ reason: 'dispatchFailed' });
    expect(patches).toMatchObject([{ state: 'failed', reason: 'dispatchFailed', callStartedAt: null }]);
  });

  it('ends a parcel it gives up before it gives back its fulfilment', async () => {
    const { settlement, steps } = settlementOf(BROKEN, { ...OLD, fulfilmentId: '70' });

    await settlement.endAfterError(SCOPE, '5');

    expect(steps).toEqual(['lock', 'end', 'release 70']);
  });

  it.each<[string, Partial<ParcelRecord>]>([
    ['is young', { ...OLD, stateAt: new Date(NOW.getTime() - DISPATCH_GIVE_UP_MS + 1) }],
    ['may be at the carrier', { ...OLD, callStartedAt: NOW }],
    ['was accepted', { ...OLD, trackingNumber: 'T-1' }],
    ['is held by a job', { ...OLD, claimedUntil: new Date(NOW.getTime() + 1) }],
  ])('keeps a parcel that %s', async (_name, row) => {
    const { settlement, steps, patches } = settlementOf(BROKEN, row);

    const failed = await settlement.endAfterError(SCOPE, '5');

    expect({ failed, patches, released: steps.filter((step) => step.startsWith('release')) }).toEqual({
      failed: null,
      patches: [],
      released: [],
    });
  });

  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const LONG_AGO = ago(10 * DISPATCH_WAIT_MS);
  type Settling = ReturnType<typeof settlementOf>;
  const byTask = ({ settlement }: Settling) => settlement.endOverdue(SCOPE, '5');
  const byAnError = ({ settlement }: Settling) => settlement.endAfterError(SCOPE, '5');
  const byAPutOff = async ({ settlement, rows }: Settling) => {
    const lease = new Date(NOW.getTime() + 1);
    const parcel = { ...rows.get('5'), claimedUntil: lease } as ParcelRecord;
    rows.set('5', parcel);
    const { callStartedAt } = parcel;
    return settlement.endInsteadOfPutOff(
      SCOPE,
      { parcel, lease },
      { reason: 'carrierRateLimited', detail: null, callStartedAt },
    );
  };

  it.each([
    ['the task, never sent', byTask, false, DISPATCH_WAIT_MS, 'dispatchFailed'],
    ['the task, asked for', byTask, true, DISPATCH_GIVE_UP_MS, 'carrierNoAnswer'],
    ['an error, never sent', byAnError, false, DISPATCH_GIVE_UP_MS, 'dispatchFailed'],
    ['an error, asked for', byAnError, true, DISPATCH_GIVE_UP_MS, 'carrierNoAnswer'],
    ['a put-off, never sent', byAPutOff, false, DISPATCH_WAIT_MS, 'carrierRateLimited'],
    ['a put-off, asked for', byAPutOff, true, DISPATCH_GIVE_UP_MS, 'carrierNoAnswer'],
  ] as const)('ends a waiting parcel at its limit and not before: %s', async (...given) => {
    const [, end, isAsked, limit, reason] = given;
    const waitedFor = (ms: number) =>
      settlementOf(PARTLY, isAsked ? { stateAt: LONG_AGO, callStartedAt: ago(ms) } : { stateAt: ago(ms) });
    const [young, old] = [waitedFor(limit - 1), waitedFor(limit)];

    const ends = [await end(young), await end(old)];

    expect(ends).toMatchObject([null, { reason }]);
    expect(young.patches).toEqual([]);
    expect(old.steps).toEqual(isAsked ? ['lock', 'end'] : ['lock', 'end', 'release 70']);
  });

  it('starts the time again at a later create, and at a new request under the old reference', async () => {
    const recreated = settlementOf(PARTLY, { stateAt: LONG_AGO, callStartedAt: ago(1) });
    const askedAgain = settlementOf(PARTLY, { stateAt: ago(1), callStartedAt: LONG_AGO });

    const ends = [await byTask(recreated), await byTask(askedAgain)];

    expect(ends).toEqual([null, null]);
  });

  it.each([
    ['the task', byTask],
    ['a put-off', byAPutOff],
  ])('gives a parcel sent again the whole wait for its turn, then ends it in doubt: %s', async (_name, end) => {
    const sentAgain = (ms: number) => settlementOf(PARTLY, { stateAt: ago(ms), callStartedAt: LONG_AGO });
    const [turnless, old] = [sentAgain(DISPATCH_WAIT_MS - 1), sentAgain(DISPATCH_WAIT_MS)];

    const ends = [await end(turnless), await end(old)];

    expect(ends).toMatchObject([null, { reason: 'carrierNoAnswer' }]);
    expect(old.steps).toEqual(['lock', 'end']);
    expect(old.rows.get('5')).toMatchObject({ callStartedAt: LONG_AGO });
  });

  it('judges a put-off by the mark its attempt leaves, not by the one it took back', async () => {
    const world = settlementOf(PARTLY, { stateAt: ago(DISPATCH_GIVE_UP_MS), callStartedAt: ago(DISPATCH_GIVE_UP_MS) });
    const parcel = world.rows.get('5');
    if (parcel === undefined) throw new Error('no parcel');

    const ended = await world.settlement.endInsteadOfPutOff(
      SCOPE,
      { parcel, lease: NOW },
      { reason: 'carrierRateLimited', detail: null, callStartedAt: null },
    );

    expect(ended).toBeNull();
  });

  it('ends no put-off parcel that another job took', async () => {
    const world = settlementOf(PARTLY, { stateAt: LONG_AGO });
    const parcel = { ...world.rows.get('5') } as ParcelRecord;
    world.rows.set('5', { ...parcel, claimedUntil: new Date(NOW.getTime() + 1) });

    const failure = { reason: 'carrierRateLimited', detail: null, callStartedAt: null } as const;
    const ended = await world.settlement.endInsteadOfPutOff(SCOPE, { parcel, lease: NOW }, failure);

    expect([ended, world.patches]).toEqual([null, []]);
  });

  it.each([
    ['the carrier accepted', { trackingNumber: 'T-1' }],
    ['a job holds', { claimedUntil: new Date(NOW.getTime() + 1) }],
  ])('never ends one %s from the task', async (_name, row) => {
    const world = settlementOf(PARTLY, { stateAt: LONG_AGO, ...row });

    expect([await byTask(world), world.patches]).toEqual([null, []]);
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

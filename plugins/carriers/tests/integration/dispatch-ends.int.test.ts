import { RateLimiter } from '@cod/plugin-rate-limit';
import { CARRIER_LIMITS, CarrierNoAnswerError, DISPATCH_BACKLOG_SOURCE, type DispatchBacklogSource } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CarrierCalls } from '../../application/carrier-calls';
import { DoubtSettlement } from '../../application/doubt-settlement';
import { OverdueDispatches } from '../../application/overdue-dispatches.service';
import { ParcelSteps } from '../../application/parcel-steps';
import { failing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { insertParcel } from './parcel-seed';

const { dispatchGiveUpMinutes: ASKED, dispatchWaitMinutes: NEVER_SENT } = CARRIER_LIMITS;
const FAULT = new TypeError('synthetic fault');
const LOCK_CONFLICT = Object.assign(new Error('synthetic'), { driverError: { code: '40P01' } });

const suite = dispatchSuite(892);
const kit = dispatchKit(suite);

const runTask = () => suite.app.get(OverdueDispatches).endAll();
const steps = () => suite.app.get(ParcelSteps);
const scope = () => kit.api().scopeOf(suite.fixtures.a);
const attempt = (parcelId: string) => kit.run(parcelId).catch(() => undefined);
const overdue = () => suite.app.get<DispatchBacklogSource>(DISPATCH_BACKLOG_SOURCE, { strict: false }).parcelsOverdue();
const stateOf = async (order: ConfirmedOrder, parcelId: string) => {
  const { state, reason } = await kit.rowOf(parcelId);
  return [state, reason, ...(await kit.fulfilmentsOf(order)).map((fulfilment) => fulfilment.state)];
};

const putBack: (() => unknown)[] = [];
afterEach(() => {
  for (const restore of putBack.splice(0)) restore();
  fakes.finds.script.length = 0;
});
const breaks = (spy: { mockRestore: () => unknown }) => putBack.push(() => spy.mockRestore());
const mended = () => {
  for (const restore of putBack.splice(0)) restore();
};

async function neverSent() {
  const order = await kit.confirmed();
  const accountId = await kit.account('finds');
  return { order, accountId, parcelId: await kit.parcel(order, accountId) };
}

async function asked() {
  const waiting = await neverSent();
  fakes.finds.script.push(failing(new CarrierNoAnswerError()));
  await attempt(waiting.parcelId);
  expect(await kit.rowOf(waiting.parcelId)).toMatchObject({ state: 'dispatching', attempts: 1 });
  return waiting;
}

const NO_TURN = {
  bucket_empty: () =>
    vi
      .spyOn(suite.app.get(RateLimiter), 'consumeRule')
      .mockResolvedValue({ allowed: false, retryAfterSeconds: 1, exhausted: true }),
  account_changed: () =>
    vi
      .spyOn(suite.app.get(CarrierCalls), 'call')
      .mockResolvedValue({ ok: false, failure: { kind: 'account_changed' } }),
} as const;

describe('a parcel whose attempts keep failing on our side', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['neverSent', 'carrierHasIt'] as const)(
    'ends in doubt once the carrier was asked, and the answer %s settles it',
    async (answer) => {
      const { order, parcelId } = await asked();
      breaks(vi.spyOn(steps(), 'openAtOrigin').mockRejectedValue(FAULT));

      await kit.waited(parcelId, ASKED - 1);
      await attempt(parcelId);
      const before = await stateOf(order, parcelId);
      await kit.waited(parcelId, 1);
      await attempt(parcelId);
      const after = await stateOf(order, parcelId);
      mended();
      const doubts = suite.app.get(DoubtSettlement);
      const accepted = { trackingNumber: `BY-${parcelId}`, carrierParcelId: null, trackingStatus: 'to-desk' } as const;
      if (answer === 'neverSent') await doubts.neverSent(await scope(), parcelId, 'member');
      else {
        const found = { accepted, by: 'member', isOutdated: () => Promise.resolve(false) } as const;
        await doubts.carrierHasIt(await scope(), parcelId, found);
      }

      expect(before).toEqual(['dispatching', null, 'Pending']);
      expect(after).toEqual(['failed', 'carrierNoAnswer', 'Pending']);
      expect(await stateOf(order, parcelId)).toEqual(
        answer === 'neverSent' ? ['failed', 'carrierNoAnswer', 'Cancelled'] : ['dispatched', null, 'Shipped'],
      );
    },
  );

  it('is ended by the task when what fails is a lock conflict, which says nothing of the parcel', async () => {
    const { order, parcelId } = await neverSent();
    breaks(vi.spyOn(steps(), 'openAtOrigin').mockRejectedValue(LOCK_CONFLICT));
    await kit.waited(parcelId, NEVER_SENT);

    await attempt(parcelId);
    const before = await stateOf(order, parcelId);
    await runTask();

    expect(before).toEqual(['dispatching', null]);
    expect(await stateOf(order, parcelId)).toEqual(['failed', 'dispatchFailed']);
  });
});

describe('a parcel the carrier accepted', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is shipped however late, and never ended', async () => {
    const { order, parcelId } = await neverSent();
    const { accepted } = await overdue();
    breaks(vi.spyOn(steps(), 'sendOff').mockRejectedValue(FAULT));
    await attempt(parcelId);
    await kit.waited(parcelId, NEVER_SENT + ASKED);

    await attempt(parcelId);
    await runTask();
    const answered = await suite.app.get(DoubtSettlement).neverSent(await scope(), parcelId, 'member');
    const during = await stateOf(order, parcelId);
    const counted = await overdue();
    mended();
    await kit.run(parcelId);

    expect(answered).toBeNull();
    expect(during).toEqual(['dispatching', null, 'Pending']);
    expect(counted.accepted).toBe(accepted + 1);
    expect(await stateOf(order, parcelId)).toEqual(['dispatched', null, 'Shipped']);
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });
});

describe('a parcel that never gets its turn', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['bucket_empty', 'carrierRateLimited'],
    ['account_changed', 'dispatchFailed'],
  ] as const)('ends under its own lease when it was never sent: %s', async (why, reason) => {
    const { order, parcelId } = await neverSent();
    breaks(NO_TURN[why]());

    await kit.waited(parcelId, NEVER_SENT - 1);
    await kit.run(parcelId);
    const before = await stateOf(order, parcelId);
    await kit.waited(parcelId, 1);
    kit.jobs.length = 0;
    await kit.run(parcelId);

    expect(before).toEqual(['dispatching', null, 'Pending']);
    expect(await stateOf(order, parcelId)).toEqual(['failed', reason, 'Cancelled']);
    expect(kit.jobs).toEqual([]);
  });

  it.each(['bucket_empty', 'account_changed'] as const)('ends in doubt when it was asked for: %s', async (why) => {
    const { order, parcelId } = await asked();
    breaks(NO_TURN[why]());

    await kit.waited(parcelId, ASKED - 1);
    await kit.run(parcelId);
    const before = await stateOf(order, parcelId);
    await kit.waited(parcelId, 1);
    await kit.run(parcelId);

    expect(before).toEqual(['dispatching', null, 'Pending']);
    expect(await stateOf(order, parcelId)).toEqual(['failed', 'carrierNoAnswer', 'Pending']);
  });
});

describe('a parcel in doubt that is sent again', { timeout: TEST_TIMEOUT_MS }, () => {
  it('waits its turn like any other, although it carries the old mark, and ends in doubt after it', async () => {
    const { order, accountId, parcelId: first } = await asked();
    await kit.waited(first, ASKED);
    await runTask();
    await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    const { callStartedAt } = await kit.rowOf(parcelId);
    breaks(NO_TURN.bucket_empty());

    await kit.waited(parcelId, ASKED + 1);
    await kit.run(parcelId);
    await kit.api().sql('UPDATE parcel SET "claimedUntil" = NULL WHERE id = $1', [parcelId]);
    await runTask();
    const waiting = await stateOf(order, parcelId);
    await kit.waited(parcelId, NEVER_SENT - ASKED);
    await kit.run(parcelId);

    expect(callStartedAt).not.toBeNull();
    expect(waiting).toEqual(['dispatching', null, 'Pending']);
    expect(await stateOf(order, parcelId)).toEqual(['failed', 'carrierNoAnswer', 'Pending']);
  });
});

describe('the gauge of overdue parcels', { timeout: TEST_TIMEOUT_MS }, () => {
  it('counts none that is still within its limit', async () => {
    const before = await overdue();
    const [marked, unmarked] = [await asked(), await neverSent()];
    await kit.waited(marked.parcelId, ASKED - 1);
    await kit.waited(unmarked.parcelId, NEVER_SENT - 1);

    expect(await overdue()).toEqual(before);
  });
});

describe('a parcel whose units cannot go back', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is kept and counted as overdue when it was never sent, and ends once the release works', async () => {
    const { order, parcelId } = await neverSent();
    const waiting = NO_TURN.bucket_empty();
    await kit.run(parcelId);
    waiting.mockRestore();
    const { notAccepted } = await overdue();
    breaks(vi.spyOn(steps().ports.fulfilments, 'release').mockRejectedValue(FAULT));
    await kit.waited(parcelId, NEVER_SENT + ASKED);
    await kit.api().sql('UPDATE parcel SET "claimedUntil" = NULL WHERE id = $1', [parcelId]);

    await runTask();
    const kept = await stateOf(order, parcelId);
    const counted = await overdue();
    mended();
    await runTask();

    expect(kept).toEqual(['dispatching', null, 'Pending']);
    expect(counted.notAccepted).toBe(notAccepted + 1);
    expect(await stateOf(order, parcelId)).toEqual(['failed', 'dispatchFailed', 'Cancelled']);
    expect(await overdue()).toMatchObject({ notAccepted });
  });

  it('ends in doubt when it was asked for, and "never sent" then shows the fault', async () => {
    const { order, parcelId } = await asked();
    breaks(vi.spyOn(steps().ports.fulfilments, 'release').mockRejectedValue(FAULT));
    await kit.waited(parcelId, ASKED);

    await runTask();
    const answering = suite.app.get(DoubtSettlement).neverSent(await scope(), parcelId, 'member');

    await expect(answering).rejects.toThrow(FAULT.message);
    expect(await stateOf(order, parcelId)).toEqual(['failed', 'carrierNoAnswer', 'Pending']);
  });
});

describe('a parcel no job comes for', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['never sent', neverSent, NEVER_SENT, 'dispatchFailed'],
    ['asked for', asked, ASKED, 'carrierNoAnswer'],
  ] as const)('is ended by the task when it was %s, and the job that comes later calls nobody', async (...given) => {
    const [, planted, limit, reason] = given;
    const { parcelId } = await planted();

    await kit.waited(parcelId, limit - 1);
    await runTask();
    const { state: before } = await kit.rowOf(parcelId);
    await kit.waited(parcelId, 1);
    await runTask();
    const calls = [fakes.finds.creates.length, fakes.finds.finds];
    await kit.run(parcelId);

    expect(before).toBe('dispatching');
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason, claimedUntil: null });
    expect([fakes.finds.creates.length, fakes.finds.finds]).toEqual(calls);
  });

  it('is ended in its own business, one run ending those of both', async () => {
    const { a, b } = suite.fixtures;
    const ofA = await neverSent();
    const { codOrderId, orderId, storeId } = await kit.confirmed(b.stores[0]);
    const carrierAccountId = await kit.account('finds', {}, b);
    const draft = { codOrderId, orderId, storeId, carrierAccountId, batchId: '9', reference: `ref-${codOrderId}` };
    const ofB = await insertParcel(suite.app, await kit.api().scopeOf(b), draft);
    for (const id of [ofA.parcelId, ofB]) await kit.waited(id, NEVER_SENT);

    await runTask();

    const ended = { state: 'failed', reason: 'dispatchFailed' };
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ ...ended, businessId: a.businessId });
    expect(await kit.rowOf(ofB)).toMatchObject({ ...ended, businessId: b.businessId });
  });
});

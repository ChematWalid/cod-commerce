import { PlatformQueues } from '@cod/plugin-platform-jobs';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { CarrierCalls } from '../../index';
import { Logger } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite } from './dispatch-kit';
import { parcelActionsKit } from './parcel-actions-kit';

const MAX_RUNS = 5;

const suite = dispatchSuite(986);
const kit = dispatchKit(suite);
const actions = parcelActionsKit(suite, kit);
const answer = (fixture: object) => {
  actions.server().answer('POST /cancel', { synthetic: true, ...fixture });
};
const failingRuns = async (parcelId: string, count: number) => {
  for (let run = 0; run < count; run += 1) await expect(actions.run(parcelId)).rejects.toThrow();
};

beforeEach(() => {
  // The bucket is tested on Valkey; here every run finds a token, whatever the machine's speed.
  const consume = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
  consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0, exhausted: false });
});

describe('a carrier that does not answer', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is asked again by the queue itself after a timeout', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const parcel = await actions.parcelAt(accountId);
    answer({ hang: true });
    const calls = actions.asked('/cancel');
    const guarded = suite.app.get(CarrierCalls);
    const call = guarded.call.bind(guarded);
    // The retry itself makes the carrier answer, so the queue cannot use up its runs before the test looks.
    vi.spyOn(guarded, 'call')
      .mockImplementationOnce((...args) => call(...args))
      .mockImplementationOnce((...args) => {
        answer({ body: { cancelled: true } });
        return call(...args);
      });
    kit.queue.live = true;

    // Act: the job and its retry run on the queue; nothing here starts them
    await actions.start('undispatch', [parcel.id]);
    await vi.waitFor(
      async () => {
        expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'done' });
      },
      { timeout: 20_000, interval: 100 },
    );

    // Assert: the run that timed out, then the retry
    expect(await actions.actionOf(parcel.id)).toMatchObject({ attempts: 2 });
    expect(actions.asked('/cancel')).toBe(calls + 2);
  });

  it('ends the action after the last run and leaves the parcel as it was', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    const before = await kit.rowOf(parcel.id);
    answer({ status: 500 });

    // Act
    await failingRuns(parcel.id, MAX_RUNS - 1);
    await actions.run(parcel.id);

    // Assert
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'failed', code: 'carriers.no-answer' });
    expect(await kit.rowOf(parcel.id)).toEqual(before);
    expect((await actions.start('undispatch', [parcel.id])).alreadyOpen).toEqual([]);
  });

  it('is not asked at all once its breaker is open', async () => {
    // Arrange: one parcel's runs open it
    const { parcel, accountId } = await actions.aCancel();
    answer({ status: 500 });
    await failingRuns(parcel.id, MAX_RUNS - 1);
    await actions.run(parcel.id);
    const next = await actions.parcelAt(accountId);
    await actions.start('undispatch', [next.id]);
    const calls = actions.asked('/cancel');

    // Act
    await actions.run(next.id);

    // Assert
    expect(actions.asked('/cancel')).toBe(calls);
    expect(await actions.actionOf(next.id)).toMatchObject({ status: 'failed', code: 'carriers.unavailable' });
  });

  it('ends the action at once when the credentials are refused, and marks the account', async () => {
    // Arrange
    const { parcel, accountId } = await actions.aCancel();
    answer({ status: 401 });

    // Act
    await actions.run(parcel.id);

    // Assert
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'failed', code: 'carriers.auth-failed' });
    expect(await kit.api().sql('SELECT status FROM carrier_account WHERE id = $1', [accountId])).toEqual([
      { status: 'auth_failed' },
    ]);
  });
});

describe('a call that must wait', { timeout: TEST_TIMEOUT_MS }, () => {
  it("waits the carrier's own time after a 429, in a job of its own", async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    answer({ status: 429, headers: { 'retry-after': '7' } });

    // Act
    await actions.run(parcel.id);

    // Assert
    const [job, ...more] = actions.heldJobs().filter(({ delayMs }) => delayMs !== undefined);
    expect(more).toEqual([]);
    expect(job?.delayMs).toBeGreaterThanOrEqual(7_000);
    expect(job?.jobId).toMatch(/^pac-\d+-r\d+$/);
    const row = await actions.actionOf(parcel.id);
    expect(row).toMatchObject({ status: 'open', attempts: 1, claimedUntil: null });
    expect((row['nextAttemptAt'] as Date).getTime()).toBeGreaterThan(Date.now() + 5_000);
  });

  it('does not count a run our own bucket turned away', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    const calls = actions.asked('/cancel');
    const consume = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
    consume.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 1, exhausted: true });

    // Act
    await actions.run(parcel.id);

    // Assert
    expect(actions.asked('/cancel')).toBe(calls);
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'open', attempts: 0 });
  });
});

describe('an answer that cannot be applied', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is applied by the next run without asking the carrier again', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    const calls = actions.asked('/cancel');
    actions.settleFaults.push(new Error('synthetic'));

    // Act
    await expect(actions.run(parcel.id)).rejects.toThrow('synthetic');
    const between = { action: await actions.actionOf(parcel.id), parcel: await kit.rowOf(parcel.id) };
    await actions.run(parcel.id);

    // Assert
    expect(between.action).toMatchObject({ status: 'open', carrierOutcome: true, claimedUntil: null });
    expect(between.parcel).toMatchObject({ rawStatus: null });
    expect(actions.asked('/cancel')).toBe(calls + 1);
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'done' });
  });

  it('ends as a failed settle, never as an unanswered call, and says why in the log', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    actions.settleFaults.push(...Array.from({ length: MAX_RUNS }, () => new TypeError('synthetic')));
    const warned = vi.spyOn(Logger, 'warn');

    // Act
    await failingRuns(parcel.id, MAX_RUNS - 1);
    await actions.run(parcel.id);

    // Assert
    expect(await actions.actionOf(parcel.id)).toMatchObject({
      status: 'failed',
      code: 'tracking.settle-failed',
      carrierOutcome: true,
    });
    expect(warned.mock.calls.map(([line]) => line)).toContainEqual(expect.stringContaining('"error":"TypeError"'));
  });

  it('does not keep the other parcels of the job from settling', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const [one, two] = [await actions.parcelAt(accountId), await actions.parcelAt(accountId)];
    const validated = [one.trackingNumber, two.trackingNumber];
    actions.server().answer('POST /validate', { synthetic: true, body: { validated } });
    await actions.start('validate', [one.id, two.id]);
    actions.settleFaults.push(new Error('synthetic'));

    // Act
    await expect(actions.run(one.id)).rejects.toThrow('synthetic');

    // Assert
    expect(await actions.actionOf(one.id)).toMatchObject({ status: 'open' });
    expect(await actions.actionOf(two.id)).toMatchObject({ status: 'done' });
  });
});

describe('a job that is lost or runs twice', { timeout: TEST_TIMEOUT_MS }, () => {
  it('asks the carrier once when a second run starts beside a live one', async () => {
    // Arrange: the first run waits inside its call
    const { parcel } = await actions.aCancel();
    const calls = actions.asked('/cancel');
    const guarded = suite.app.get(CarrierCalls);
    const call = guarded.call.bind(guarded);
    let goOn = (): void => undefined;
    const held = new Promise<void>((resolve) => (goOn = resolve));
    const reached = vi.spyOn(guarded, 'call').mockImplementationOnce(async (...args) => (await held, call(...args)));
    const first = actions.run(parcel.id);
    await vi.waitFor(() => {
      expect(reached).toHaveBeenCalled();
    });

    // Act
    await kit.reconcile('missing');
    const requeued = actions.heldJobs();
    await actions.run(parcel.id);
    goOn();
    await first;

    // Assert
    expect(requeued).toEqual([]);
    expect(actions.asked('/cancel')).toBe(calls + 1);
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'done' });
  });

  it('writes nothing once its lease is over and another run went on', async () => {
    // Arrange: the answer arrives after another run took the action
    const { parcel } = await actions.aCancel();
    const guarded = suite.app.get(CarrierCalls);
    const call = guarded.call.bind(guarded);
    vi.spyOn(guarded, 'call').mockImplementationOnce(async (...args) => {
      const answered = await call(...args);
      await actions.expire(parcel.id);
      await actions.run(parcel.id);
      return answered;
    });
    const settles = actions.settled.length;

    // Act
    await actions.run(parcel.id);

    // Assert
    expect(actions.settled).toHaveLength(settles + 1);
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'done' });
  });

  it('is queued again by the reconciler, once per job, when the queue was away', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const [one, two] = [await actions.parcelAt(accountId), await actions.parcelAt(accountId)];
    const logged = vi.spyOn(Logger, 'error');
    vi.spyOn(suite.app.get(PlatformQueues), 'add').mockRejectedValueOnce(new Error('valkey away'));
    await actions.start('refresh', [one.id, two.id]);
    await vi.waitFor(() => {
      expect(logged.mock.calls.map(([line]) => line)).toContainEqual(expect.stringContaining('action.not_queued'));
    });
    const { groupId } = (await actions.actionOf(one.id)) as { groupId: string };
    const queuedNow = async () => {
      await kit.reconcile();
      return actions.heldJobs().filter((job) => job.groupId === groupId).length;
    };

    // Act
    const tooSoon = await queuedNow();
    for (const { id } of [one, two]) await actions.expire(id);
    await kit.api().sql(
      `UPDATE parcel_action SET "createdAt" = (SELECT min("createdAt") FROM parcel_action
      WHERE "groupId" = $1) WHERE "groupId" = $1`,
      [groupId],
    );
    const lost = await queuedNow();
    const justQueued = await queuedNow();

    // Assert
    expect([tooSoon, lost, justQueued]).toEqual([0, 1, 0]);
  });

  it('is ended by the reconciler when its last run died', async () => {
    // Arrange
    const { parcel } = await actions.aCancel();
    await kit.api().sql('UPDATE parcel_action SET attempts = $2 WHERE "parcelId" = $1', [parcel.id, MAX_RUNS]);
    await actions.expire(parcel.id);
    await kit.api().sql(`UPDATE parcel_action SET "nextAttemptAt" = "createdAt" WHERE "parcelId" = $1`, [parcel.id]);

    // Act
    await kit.reconcile();

    // Assert
    expect(await actions.actionOf(parcel.id)).toMatchObject({ status: 'failed', code: 'carriers.no-answer' });
  });
});

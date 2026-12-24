import { PLATFORM_CLOCK, type PlatformClock, PlatformQueues } from '@cod/plugin-platform-jobs';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { CarrierUnavailableError } from '@cod/shared';
import { Logger } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { failing, refusing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { connectOnlyAdapter, ParcelRepository } from '../../index';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

/** One window of the catalogue's rate, so a call finds a full bucket. */
const BUCKET_WINDOW_MS = 1_100;
/** The failures that open a breaker (D103), and how long it then stays open. */
const OUTAGES = 5;
const BREAKER_OPEN_MS = 60_000;

/** A system of the catalogue that no fake of this suite takes. */
const FORM_ONLY = 'wecan';

const suite = dispatchSuite(980);
const kit = dispatchKit(suite);
const a = () => suite.fixtures.a;
const refill = () => new Promise((resolve) => setTimeout(resolve, BUCKET_WINDOW_MS));
const setStatus = (status: 'active' | 'suspended') =>
  kit.api().sql('UPDATE business SET status = $2 WHERE id = $1', [a().businessId, status]);

/** A dispatched order of a new account; its job has not run. */
async function asked() {
  const order = await kit.confirmed();
  const accountId = await kit.account('finds');
  const { batchId } = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
  return { order, accountId, batchId, parcelId: kit.jobs[0]?.parcelId ?? '' };
}

describe('a carrier that is down (D5112)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('opens the breaker, keeps the orders Confirmed as unavailable, and takes them later', async () => {
    // Arrange: one order's calls find the carrier down until the breaker opens
    const { order: first, accountId, parcelId } = await asked();
    fakes.finds.onFind = () => Promise.reject(new CarrierUnavailableError());
    fakes.finds.script.push(failing(new CarrierUnavailableError()));
    for (let call = 0; call < OUTAGES; call += 1) await kit.run(parcelId).catch(() => undefined);
    await refill();
    const order = await kit.confirmed();
    await kit.api().asOwner(a());
    const { batchId } = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    const creates = fakes.finds.creates.length;

    // Act
    await kit.run(kit.jobs[0]?.parcelId ?? '');
    const during = { result: await kit.batch(batchId), row: await kit.orderRowOf(order) };
    fakes.finds.onFind = () => Promise.resolve();
    const clock = suite.app.get<PlatformClock>(PLATFORM_CLOCK);
    const later = vi.spyOn(clock, 'now').mockImplementation(() => Date.now() + BREAKER_OPEN_MS + 1_000);
    const again = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    await kit.run(kit.jobs[0]?.parcelId ?? '');
    later.mockRestore();

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', attempts: OUTAGES });
    expect(await kit.orderRowOf(first)).toMatchObject({ status: 'Confirmed' });
    expect(during.result.failureReasons).toEqual([
      { codOrderId: order.codOrderId, reason: 'carrierUnavailable', detail: null },
    ]);
    expect(during.row).toMatchObject({ status: 'Confirmed' });
    expect(fakes.finds.creates).toHaveLength(creates + 1);
    expect((await kit.batch(again.batchId)).dispatchedOrders).toEqual([order.codOrderId]);
  });

  it('sends nothing with a carrier that only has a connect form yet, and says so', async () => {
    // Arrange
    suite.app.get(CarrierAdapterRegistry).register(connectOnlyAdapter(FORM_ONLY, []));
    const order = await kit.confirmed();
    const agentId = await kit.account('finds');
    await kit.api().sql('UPDATE carrier_account SET system = $2 WHERE id = $1', [agentId, FORM_ONLY]);

    // Act
    const { failures } = await kit.dispatch({ ids: [order.codOrderId], agentId });

    // Assert
    expect(failures).toMatchObject([{ codOrderId: order.codOrderId, reason: 'carrierNotReady' }]);
    expect(kit.jobs).toEqual([]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed' });
  });

  it('never takes our own database for the carrier: its faults open no breaker', async () => {
    // Arrange: every mark of a started call fails, as often as opens a breaker
    const { parcelId } = await asked();
    const parcels = suite.app.get(ParcelRepository);
    const updateHeld = parcels.updateHeld.bind(parcels);
    const away = vi
      .spyOn(parcels, 'updateHeld')
      .mockImplementation((scope, id, lease, patch) =>
        patch.attempts === undefined ? updateHeld(scope, id, lease, patch) : Promise.reject(new Error('database away')),
      );
    for (let call = 0; call < OUTAGES; call += 1) {
      await expect(kit.run(parcelId)).rejects.toThrow('database away');
    }
    away.mockRestore();
    await refill();

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 1 });
  });

  it('puts a parcel off without using a call when the account has none left this second', async () => {
    // Arrange: the bucket itself is tested on Valkey; here it is empty once, whatever the machine's speed
    const parcelId = await kit.parcel(await kit.confirmed(), await kit.account('finds'));
    kit.jobs.length = 0;
    const consume = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
    consume.mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 1, exhausted: true });

    // Act
    await kit.run(parcelId);

    // Assert
    expect(consume).toHaveBeenCalledOnce();
    expect(await kit.rowOf(parcelId)).toMatchObject({
      state: 'dispatching',
      attempts: 0,
      callStartedAt: null,
      claimedUntil: null,
    });
    expect(kit.jobs).toMatchObject([{ parcelId }]);
    expect(kit.jobs[0]?.delayMs).toBeGreaterThanOrEqual(1_000);
  });
});

describe('a job that is lost', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is queued again by the reconciler, once, when the queue was away as the orders were sent', async () => {
    // Arrange
    const error = vi.spyOn(Logger, 'error');
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');
    vi.spyOn(suite.app.get(PlatformQueues), 'add').mockRejectedValueOnce(new Error('valkey away'));
    const { batchId } = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    const [row] = await kit
      .api()
      .sql<{ id: string }>('SELECT id FROM parcel WHERE "codOrderId" = $1', [order.codOrderId]);
    const parcelId = row?.id ?? '';

    // Act
    const tooSoon = await kit.reconcile();
    await kit.expire(parcelId);
    const queued = await kit.reconcile();
    const justQueued = await kit.reconcile();
    await kit.run(parcelId);

    // Assert
    expect(error.mock.calls.map(([line]) => line)).toContainEqual(
      expect.stringContaining('carriers.dispatch.not_queued'),
    );
    expect([tooSoon, justQueued].flat()).not.toContain(parcelId);
    expect(queued).toContain(parcelId);
    expect((await kit.batch(batchId)).dispatchedOrders).toEqual([order.codOrderId]);
  });

  it('ends after its last call: the units go back and the merchant hears the carrier may have it', async () => {
    // Arrange: the fifth call's worker died
    const { order, parcelId } = await asked();
    fakes.finds.script.push(failing(new CarrierUnavailableError()));
    await kit.run(parcelId).catch(() => undefined);
    await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
    await kit.expire(parcelId);

    // Act
    const queued = await kit.reconcile();

    // Assert
    expect(queued).not.toContain(parcelId);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', claimedUntil: null });
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
  });
});

describe('a suspended business (P5.S1)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('starts no dispatch', async () => {
    // Arrange
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');

    // Act
    await setStatus('suspended');
    const answer = await kit.api().rest('POST', '/orders/dispatch', { ids: [order.codOrderId], agentId: accountId });
    await setStatus('active');

    // Assert
    expect(answer.status).toBe(403);
    expect(await kit.api().sql('SELECT id FROM parcel WHERE "codOrderId" = $1', [order.codOrderId])).toEqual([]);
  });

  it('calls no carrier for a batch queued before, and gives the units back', async () => {
    // Arrange
    const { order, parcelId } = await asked();
    const creates = fakes.finds.creates.length;

    // Act
    await setStatus('suspended');
    await kit.run(parcelId);
    await setStatus('active');

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({
      state: 'failed',
      reason: 'businessSuspended',
      callStartedAt: null,
    });
    expect(fakes.finds.creates).toHaveLength(creates);
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed' });
  });

  it('still records a parcel the carrier took just before', async () => {
    // Arrange
    const { order, parcelId } = await asked();
    fakes.finds.script.push(async (_input, make) => {
      await setStatus('suspended');
      return make();
    });

    // Act
    await kit.run(parcelId);
    await setStatus('active');

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });
});

describe('what a dispatch logs', { timeout: TEST_TIMEOUT_MS }, () => {
  it('holds ids and codes, never the buyer or the words of the carrier', async () => {
    // Arrange
    const lines: string[] = [];
    for (const level of ['error', 'warn', 'info', 'verbose', 'debug'] as const) {
      vi.spyOn(Logger, level).mockImplementation((message: unknown) => {
        lines.push(String(message));
      });
    }
    const { order, parcelId } = await asked();
    fakes.finds.script.push(refusing('carrierRejected', 'Amina Buyer, 0555123456, unknown street'));

    // Act
    await kit.run(parcelId);
    vi.restoreAllMocks();

    // Assert
    const ours = lines.filter((line) => line.includes('carriers.dispatch.'));
    expect(ours).toContainEqual(expect.stringMatching(/failed.*carrierRejected/));
    const { customerName, phoneE164 } = (await kit.orderRowOf(order)) as { customerName: string; phoneE164: string };
    for (const secret of [customerName, phoneE164, 'unknown street', '0555123456']) {
      expect(lines.join('\n')).not.toContain(secret);
    }
  });
});

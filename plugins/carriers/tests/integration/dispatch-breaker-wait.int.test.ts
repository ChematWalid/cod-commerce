import {
  BREAKER_FAILURE_THRESHOLD,
  BREAKER_OPEN_MS,
  PLATFORM_CLOCK,
  type PlatformClock,
} from '@cod/plugin-platform-jobs';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { failing, losing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const MAX_TRIES = 5;

const suite = dispatchSuite(974);
const kit = dispatchKit(suite);

/** A confirmed order whose parcel waits for its first job. */
async function aParcelOf(accountId: string) {
  const order = await kit.confirmed();
  return { order, parcelId: await kit.parcel(order, accountId) };
}

/** Enough parcels find the carrier down before anything is sent for the account's breaker to open. */
async function openBreaker(accountId: string): Promise<void> {
  for (let failure = 0; failure < BREAKER_FAILURE_THRESHOLD; failure += 1) {
    const { parcelId } = await aParcelOf(accountId);
    fakes.finds.script.push(failing(new CarrierUnavailableError({ notSent: true })));
    await kit.run(parcelId);
  }
  kit.jobs.length = 0;
}

let restoreClock = (): void => undefined;

/** The time is over that the breaker stays open. */
function breakerTimeOver(): void {
  const clock = suite.app.get<PlatformClock>(PLATFORM_CLOCK);
  const now = vi.spyOn(clock, 'now').mockImplementation(() => Date.now() + BREAKER_OPEN_MS + 1_000);
  restoreClock = () => {
    now.mockRestore();
  };
}

describe('a parcel whose account has an open breaker (D5712)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    // The bucket has its own tests; here every job gets its turn, whatever the machine's speed.
    vi.spyOn(suite.app.get(RateLimiter), 'consumeRule').mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
      exhausted: false,
    });
  });

  afterEach(() => {
    restoreClock();
    fakes.finds.script.length = 0;
  });

  it('is never sent again when the carrier may already have it', async () => {
    // Arrange: the carrier made the parcel, its answer was lost, and then the breaker opened
    const accountId = await kit.account('finds');
    const { order, parcelId } = await aParcelOf(accountId);
    fakes.finds.script.push(losing(new CarrierNoAnswerError()));
    await kit.run(parcelId).catch(() => undefined);
    const made = fakes.finds.parcels.length;
    await openBreaker(accountId);

    // Act
    await kit.run(parcelId);

    // Assert
    const row = await kit.rowOf(parcelId);
    expect(row).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', claimedUntil: null });
    expect(row['callStartedAt']).not.toBeNull();
    expect(kit.jobs).toEqual([]);
    expect(fakes.finds.parcels).toHaveLength(made);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed' });
  });

  it('waits past the open time, a second job spending no try, and is then sent once, as the order is by then', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const waiting = await aParcelOf(accountId);
    await openBreaker(accountId);
    const creates = fakes.finds.creates.length;

    // Act
    await kit.run(waiting.parcelId);
    await kit.runNow(waiting.parcelId);
    const during = { row: await kit.rowOf(waiting.parcelId), jobs: [...kit.jobs], creates: fakes.finds.creates.length };
    await kit
      .api()
      .sql(`UPDATE cod_order SET "customerName" = 'Edited Buyer', total = 4321 WHERE id = $1`, [
        waiting.order.codOrderId,
      ]);
    breakerTimeOver();
    await kit.run(waiting.parcelId);

    // Assert
    expect(during.row).toMatchObject({
      state: 'dispatching',
      attempts: 1,
      callStartedAt: null,
      claimedUntil: expect.any(Date) as Date,
    });
    expect(during.jobs).toMatchObject([{ parcelId: waiting.parcelId }]);
    expect(during.jobs[0]?.delayMs).toBeGreaterThanOrEqual(BREAKER_OPEN_MS);
    expect(during.jobs[0]?.delayMs).toBeLessThanOrEqual(2 * BREAKER_OPEN_MS);
    expect(during.creates).toBe(creates);
    expect(fakes.finds.creates).toHaveLength(creates + 1);
    expect(fakes.finds.creates.at(-1)).toMatchObject({ recipient: { name: 'Edited Buyer' }, collect: 4321 });
    expect(await kit.rowOf(waiting.parcelId)).toMatchObject({ state: 'dispatched' });
  });

  it('keeps its order from being cancelled while it waits, so what goes out is what the merchant sees', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const waiting = await aParcelOf(accountId);
    await openBreaker(accountId);
    await kit.run(waiting.parcelId);
    const creates = fakes.finds.creates.length;

    // Act
    await kit.api().asOwner(suite.fixtures.a);
    const cancelled = await kit.api().rest('POST', `/orders/cancel/${waiting.order.codOrderId}`, {});
    breakerTimeOver();
    await kit.run(waiting.parcelId);

    // Assert
    expect(cancelled).toMatchObject({ status: 422, body: { code: 'order-ops.cancel-fulfilment-first' } });
    expect(await kit.orderRowOf(waiting.order)).toMatchObject({ status: 'Shipped' });
    expect(await kit.rowOf(waiting.parcelId)).toMatchObject({ state: 'dispatched' });
    expect(fakes.finds.creates).toHaveLength(creates + 1);
  });

  it('comes back at another moment than the next one, and ends as not reached after five tries', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    const [one, other] = [await aParcelOf(accountId), await aParcelOf(accountId)];
    await openBreaker(accountId);
    const creates = fakes.finds.creates.length;

    // Act
    for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) await kit.run(one.parcelId);
    await kit.run(other.parcelId);

    // Assert: four waits of the one and the first of the other
    const delays = kit.jobs.map(({ delayMs }) => delayMs);
    expect(delays).toHaveLength(MAX_TRIES);
    expect(new Set(delays).size).toBeGreaterThan(1);
    expect(await kit.rowOf(one.parcelId)).toMatchObject({
      state: 'failed',
      reason: 'carrierUnavailable',
      callStartedAt: null,
    });
    expect(await kit.orderRowOf(one.order)).toMatchObject({ status: 'Confirmed' });
    expect(fakes.finds.creates).toHaveLength(creates);
  });
});

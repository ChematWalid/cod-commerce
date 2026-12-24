import {
  CARRIER_ROUTES,
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  type CarrierRejection,
  orderDispatchedPayloadSchema,
} from '@cod/shared';
import { OutboxService } from '@cod/plugin-platform-outbox';
import { RateLimiter } from '@cod/plugin-rate-limit';
import { OrderService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ParcelRepository } from '../../index';
import { DispatchQueue } from '../../infrastructure/dispatch.queue';
import { answering, failing, losing, refusing } from '../fixtures/dispatching-carrier';
import { pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { parcelsOf } from './dispatch-parcels';
import { TOKEN_TWO } from './endpoint-registry';

const suite = dispatchSuite(976);
const kit = dispatchKit(suite);
const { aParcel, expectReleased } = parcelsOf(kit);

describe('the dispatch job (P5.S1)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('sends the parcel, ships the order as the platform and tells it once', async () => {
    // Arrange
    const { order, accountId, parcelId, atCarrier } = await aParcel('finds', answering({ awaitingValidation: true }));
    await kit
      .api()
      .sql(`UPDATE cod_order SET "lastTouchedAt" = '2026-12-01Z', "lastTouchedById" = 77 WHERE id = $1`, [
        order.codOrderId,
      ]);

    // Act
    await kit.run(parcelId);

    // Assert
    const parcel = await kit.rowOf(parcelId);
    const { trackingNumber, dispatchedAt } = parcel;
    expect(parcel).toMatchObject({
      state: 'dispatched',
      attempts: 1,
      trackingStatus: 'awaiting-validation',
      claimedUntil: null,
      nextAttemptAt: null,
      reason: null,
    });
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.orderRowOf(order)).toMatchObject({
      status: 'Shipped',
      carrierAccountId: accountId,
      trackingNumber,
      dispatchedAt,
      trackingStatus: 'awaiting-validation',
      lastTouchedAt: new Date('2026-12-01T00:00:00.000Z'),
      lastTouchedById: 77,
    });
    const [event, ...more] = await kit.eventsOf(order);
    expect(more).toEqual([]);
    expect(orderDispatchedPayloadSchema.parse(event?.payload)).toEqual({
      codOrderId: order.codOrderId,
      orderId: order.orderId,
      storeId: order.storeId,
      parcelId,
      carrierAccountId: accountId,
      system: 'noest',
      trackingNumber,
      dispatchedAt: (dispatchedAt as Date).toISOString(),
    });
  });

  it('runs on the dispatch queue, again when the first answer is lost', async () => {
    // Arrange
    const { order, parcelId, atCarrier } = await aParcel('finds', losing(new CarrierNoAnswerError()));
    kit.queue.live = true;

    // Act
    await suite.app.get(DispatchQueue).add(await kit.api().scopeOf(suite.fixtures.a), parcelId);

    // Assert
    await vi.waitFor(async () => {
      expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    }, 20_000);
    kit.queue.live = false;
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it.each<CarrierRejection>([
    'wrongPhone',
    'provinceUnavailable',
    'townUnavailable',
    'senderBalanceRequired',
    'carrierRejected',
  ])(
    'ends a parcel the carrier refuses as %s at once, with a short detail, and gives the units back',
    async (reason) => {
      // Arrange
      const { order, parcelId, atCarrier } = await aParcel('neither', refusing(reason, `No\n${'x'.repeat(500)}`));

      // Act
      await kit.run(parcelId);

      // Assert
      const parcel = await kit.rowOf(parcelId);
      expect(parcel).toMatchObject({ state: 'failed', reason, callStartedAt: null, claimedUntil: null });
      expect(parcel['reasonDetail']).toBe(`No ${'x'.repeat(197)}`);
      expect(atCarrier()).toEqual({ creates: 1, parcels: 0 });
      await expectReleased(order);
    },
  );

  it('ends a refused sign-in at once and marks the account', async () => {
    // Arrange
    const { order, accountId, parcelId } = await aParcel('neither', failing(new CarrierAuthError()));

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ reason: 'carrierAuthFailed', callStartedAt: null });
    expect(await kit.api().sql('SELECT status FROM carrier_account WHERE id = $1', [accountId])).toEqual([
      { status: 'auth_failed' },
    ]);
    await expectReleased(order);
  });

  it('waits as long as a 429 asks, five calls at most, then ends as rate limited', async () => {
    // Arrange
    const limited = failing(new CarrierRateLimitedError(12));
    const { order, parcelId, atCarrier } = await aParcel('neither', limited, limited, limited, limited, limited);
    kit.jobs.length = 0;

    // Act
    await kit.run(parcelId);
    const waiting = await kit.rowOf(parcelId);
    for (let call = 0; call < 5; call += 1) await kit.run(parcelId);

    // Assert
    expect(waiting).toMatchObject({
      state: 'dispatching',
      callStartedAt: null,
      claimedUntil: expect.any(Date) as Date,
      attempts: 1,
    });
    expect((waiting['nextAttemptAt'] as Date).getTime()).toBeGreaterThan(Date.now());
    // BullMQ drops a job whose id it still knows, so four waits need four ids.
    expect(new Set(kit.jobs.map(({ jobId }) => jobId)).size).toBe(4);
    for (const { jobId, delayMs } of kit.jobs) {
      expect(jobId).toMatch(new RegExp(`^dsp-${parcelId}-r\\d+$`));
      expect(delayMs).toBeGreaterThanOrEqual(12_000);
      expect(delayMs).toBeLessThanOrEqual(24_000);
    }
    expect(atCarrier()).toEqual({ creates: 5, parcels: 0 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierRateLimited', attempts: 5 });
    await expectReleased(order);
  });

  it('counts no call that was put off before anything was sent, and dispatches once its turn comes', async () => {
    // Arrange
    const putOff = failing(new CarrierRateLimitedError(12, { notSent: true }));
    const { parcelId, atCarrier } = await aParcel('neither', putOff, putOff, putOff, putOff, putOff);
    kit.jobs.length = 0;
    // The account's own bucket holds five calls a second, so a fast machine would find it empty at the sixth.
    const consume = vi.spyOn(suite.app.get(RateLimiter), 'consumeRule');
    const turn = { allowed: true, retryAfterSeconds: 0, exhausted: false };
    for (let call = 0; call < 5; call += 1) consume.mockResolvedValueOnce(turn);
    consume
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 1, exhausted: true })
      .mockResolvedValueOnce(turn);

    // Act
    for (let call = 0; call < 6; call += 1) await kit.run(parcelId);
    const waiting = await kit.rowOf(parcelId);
    const delays = kit.jobs.map(({ delayMs = 0 }) => delayMs);
    await kit.run(parcelId);
    consume.mockRestore();

    // Assert: five times the adapter's 12 s, then our bucket's 1 s, each with up to as much again
    expect(delays.map((ms) => (ms >= 12_000 && ms <= 24_000 ? 'adapter' : ms <= 2_000 ? 'bucket' : ms))).toEqual([
      ...Array<string>(5).fill('adapter'),
      'bucket',
    ]);
    expect(waiting).toMatchObject({
      state: 'dispatching',
      attempts: 0,
      callStartedAt: null,
      claimedUntil: expect.any(Date) as Date,
    });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 1 });
    expect(atCarrier().parcels).toBe(1);
  });

  it('calls nobody for an order cancelled since, and sends an edited one as it is now', async () => {
    // Arrange
    const cancelled = await aParcel('finds');
    await kit.api().asOwner(suite.fixtures.a);
    const answer = await kit.api().rest('POST', `/orders/cancel/${cancelled.order.codOrderId}`, {});
    const edited = await aParcel('finds');
    await kit
      .api()
      .sql(`UPDATE cod_order SET "customerName" = 'Edited Buyer', total = 4321 WHERE id = $1`, [
        edited.order.codOrderId,
      ]);

    // Act
    await kit.run(cancelled.parcelId);
    await kit.run(edited.parcelId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await kit.rowOf(cancelled.parcelId)).toMatchObject({ state: 'failed', reason: 'notConfirmed', attempts: 0 });
    expect(cancelled.atCarrier()).toEqual({ creates: 0, parcels: 0 });
    expect(fakes.finds.creates.at(-1)).toMatchObject({ recipient: { name: 'Edited Buyer' }, collect: 4321 });
  });

  it('sends nothing when the mark of the call cannot be saved, and calls once it can', async () => {
    // Arrange
    const { parcelId, atCarrier } = await aParcel('neither');
    vi.spyOn(suite.app.get(ParcelRepository), 'updateHeld').mockRejectedValueOnce(new Error('database away'));

    // Act
    await expect(kit.run(parcelId)).rejects.toThrow('database away');
    const unsent = { row: await kit.rowOf(parcelId), carrier: atCarrier() };
    await kit.run(parcelId);

    // Assert
    expect(unsent).toMatchObject({
      row: { state: 'dispatching', callStartedAt: null, attempts: 0, claimedUntil: null },
      carrier: { creates: 0 },
    });
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
  });

  it('retries the ship alone when saving it fails after the yes', async () => {
    // Arrange
    const { order, parcelId, atCarrier } = await aParcel('neither');
    const outbox = suite.app.get(OutboxService);
    const add = outbox.add.bind(outbox);
    const away = vi
      .spyOn(outbox, 'add')
      .mockImplementation((scope, event) =>
        event.topic === 'order.dispatched' ? Promise.reject(new Error('outbox away')) : add(scope, event),
      );

    // Act
    await expect(kit.run(parcelId)).rejects.toThrow('outbox away');
    const between = [await kit.rowOf(parcelId), await kit.orderRowOf(order)];
    away.mockRestore();
    await kit.run(parcelId);

    // Assert
    expect(between).toMatchObject([
      { state: 'dispatching', trackingNumber: expect.stringMatching(/^T-/) as string, claimedUntil: null },
      { status: 'Confirmed', trackingNumber: null },
    ]);
    expect(atCarrier()).toEqual({ creates: 1, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 1 });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it('uses the credentials saved last', async () => {
    // Arrange
    const { accountId, parcelId } = await aParcel('finds');
    await kit.api().rest('PATCH', pathOf(CARRIER_ROUTES.account, accountId), { fields: { token: TOKEN_TWO } });

    // Act
    await kit.run(parcelId);

    // Assert
    expect(fakes.finds.tokens.at(-1)).toBe(TOKEN_TWO);
  });

  it('ends a refused parcel whose fulfilment a platform admin shipped meanwhile, and leaves that order alone', async () => {
    // Arrange
    const { order, parcelId } = await aParcel('neither', async ({ reference }) => {
      const [fulfilment] = await kit.fulfilmentsOf(order);
      const ctx = await storeContext(suite.app, suite.fixtures.a.stores[0], 'admin');
      await suite.app.get(OrderService).transitionFulfillmentToState(ctx, fulfilment?.id ?? '', 'Shipped');
      return { kind: 'rejected', reference, reason: 'carrierRejected', detail: null };
    });

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierRejected' });
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Shipped' }]);
  });
});

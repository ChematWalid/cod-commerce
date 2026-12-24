import { CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { type DispatchFake, failing, losing, refusing } from '../fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { parcelsOf } from './dispatch-parcels';

const suite = dispatchSuite(978);
const kit = dispatchKit(suite);
const { aParcel, expectReleased } = parcelsOf(kit);

/** Dispatches the order and runs its job until it is settled; answers the parcel and what the POST refused. */
async function dispatched(codOrderId: string, agentId: string, more: object = {}) {
  const { failures } = await kit.dispatch({ ids: [codOrderId], agentId, ...more });
  const parcelId = kit.jobs[0]?.parcelId;
  for (let attempt = 0; attempt < 6 && parcelId !== undefined; attempt += 1) {
    await kit.run(parcelId).catch(() => undefined);
  }
  return { reason: failures[0]?.reason, parcel: parcelId === undefined ? null : await kit.rowOf(parcelId) };
}

/** An order whose one dispatch through a new account of `kind` got no answer, though the carrier made the parcel. */
async function unanswered(kind: DispatchFake) {
  const order = await kit.confirmed();
  const accountId = await kit.account(kind);
  fakes[kind].script.push(losing(new CarrierNoAnswerError()));
  const { failures } = await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
  const parcelId = kit.jobs[0]?.parcelId ?? '';
  await kit.run(parcelId).catch(() => undefined);
  // What the reconciler does once the last attempt is gone.
  await kit.api().sql('UPDATE parcel SET attempts = 5 WHERE id = $1', [parcelId]);
  await kit.expire(parcelId);
  await kit.reconcile();
  const first = await kit.rowOf(parcelId);
  const made = () => fakes[kind].parcels.filter(({ input }) => input.orderNumber === orderNumber).length;
  const { orderNumber } = (await kit.orderRowOf(order)) as { orderNumber: string };
  return { order, accountId, failures, first, made };
}

describe('dispatching an order the carrier may already have (B1)', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each(['finds', 'idempotent'] as const)(
    'goes on under the same reference with a carrier that %s, so there is one parcel',
    async (kind) => {
      // Arrange
      const { order, accountId, first, made } = await unanswered(kind);

      // Act
      const { reason, parcel } = await dispatched(order.codOrderId, accountId);

      // Assert
      expect(first).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer' });
      expect(first['callStartedAt']).not.toBeNull();
      expect(reason).toBeUndefined();
      expect(parcel).toMatchObject({ state: 'dispatched', reference: first['reference'] });
      expect(parcel?.['id']).not.toBe(first['id']);
      expect(made()).toBe(1);
      expect(await kit.eventsOf(order)).toHaveLength(1);
    },
  );

  it('asks the member first with a carrier that can tell nothing, then makes a new parcel', async () => {
    // Arrange
    const { order, accountId, first } = await unanswered('neither');

    // Act
    const asked = await dispatched(order.codOrderId, accountId);
    const accepted = await dispatched(order.codOrderId, accountId, { retryUnanswered: true });

    // Assert
    expect(asked).toEqual({ reason: 'carrierNoAnswer', parcel: null });
    expect(accepted.parcel).toMatchObject({ state: 'dispatched' });
    expect(accepted.parcel?.['reference']).not.toBe(first['reference']);
  });

  it('asks the member first when another account is chosen', async () => {
    // Arrange
    const { order } = await unanswered('finds');

    // Act
    const asked = await dispatched(order.codOrderId, await kit.account('finds'));

    // Assert
    expect(asked).toEqual({ reason: 'carrierNoAnswer', parcel: null });
  });

  it.each(['finds', 'idempotent'] as const)(
    'asks the member first once the account has another login (a carrier that %s)',
    async (kind) => {
      // Arrange
      const { order, accountId, made } = await unanswered(kind);
      await kit.changeLogin(accountId);

      // Act
      const asked = await dispatched(order.codOrderId, accountId);

      // Assert
      expect(asked).toEqual({ reason: 'carrierNoAnswer', parcel: null });
      expect(made()).toBe(1);
    },
  );

  it('asks nothing of a login saved between the new dispatch and its job', async () => {
    // Arrange
    const { order, accountId, made } = await unanswered('finds');
    await kit.dispatch({ ids: [order.codOrderId], agentId: accountId });
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.changeLogin(accountId);
    const { finds } = fakes.finds;

    // Act
    await kit.run(parcelId);

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ reason: 'carrierNoAnswer', reasonDetail: 'outdated' });
    expect(fakes.finds.finds).toBe(finds);
    expect(made()).toBe(1);
  });

  it('asks the member first once the carrier is known to have an older version, then sends the new one', async () => {
    // Arrange
    const { order, accountId, made } = await unanswered('finds');
    await kit.api().sql('UPDATE cod_order SET total = 1234 WHERE id = $1', [order.codOrderId]);

    // Act
    const outdated = await dispatched(order.codOrderId, accountId);
    const asked = await dispatched(order.codOrderId, accountId);
    const accepted = await dispatched(order.codOrderId, accountId, { retryUnanswered: true });

    // Assert
    expect(outdated.parcel).toMatchObject({ reason: 'carrierNoAnswer', reasonDetail: 'outdated' });
    expect(asked).toEqual({ reason: 'carrierNoAnswer', parcel: null });
    expect(accepted.parcel).toMatchObject({ state: 'dispatched' });
    expect(made()).toBe(2);
    expect(fakes.finds.parcels.at(-1)?.input.collect).toBe(1234);
  });

  it('starts afresh once the carrier refused that reference, so it certainly has nothing', async () => {
    // Arrange
    const { order, accountId, first } = await unanswered('idempotent');
    await kit.passGrace(String(first['id']));
    fakes.idempotent.script.push(refusing('wrongPhone'));
    const refused = await dispatched(order.codOrderId, accountId);
    await kit.api().sql(`UPDATE cod_order SET "phoneE164" = '+213661000002' WHERE id = $1`, [order.codOrderId]);

    // Act
    const { reason, parcel } = await dispatched(order.codOrderId, accountId);

    // Assert
    expect(refused.parcel).toMatchObject({ reason: 'wrongPhone', callStartedAt: null, reference: first['reference'] });
    expect(reason).toBeUndefined();
    expect(parcel).toMatchObject({ state: 'dispatched' });
    expect(parcel?.['reference']).not.toBe(first['reference']);
  });
});

describe('a carrier that is down before a parcel is asked of it', { timeout: TEST_TIMEOUT_MS }, () => {
  it('tries again after an outage before anything was sent, and never once the parcel may be out (issue 716)', async () => {
    // Arrange: a carrier that can tell nothing, down while its towns are read, then lost as it makes the parcel
    const down = failing(new CarrierUnavailableError({ notSent: true }));
    const { order, parcelId, atCarrier } = await aParcel('neither', down, losing(new CarrierUnavailableError()));
    kit.jobs.length = 0;

    // Act
    await kit.run(parcelId);
    const waiting = await kit.rowOf(parcelId);
    const queued = kit.jobs.length;
    for (let run = 0; run < 3; run += 1) await kit.run(parcelId).catch(() => undefined);

    // Assert
    expect(waiting).toMatchObject({ state: 'dispatching', attempts: 1, callStartedAt: null });
    // Held for any other job, and free a second before its own next one (issue 623).
    const [free, next] = [waiting['claimedUntil'], waiting['nextAttemptAt']] as [Date, Date];
    expect(next.getTime() - free.getTime()).toBe(1_000);
    expect(queued).toBe(1);
    expect(atCarrier()).toEqual({ creates: 2, parcels: 1 });
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'carrierNoAnswer', attempts: 2 });
    await expectReleased(order);
  });
});

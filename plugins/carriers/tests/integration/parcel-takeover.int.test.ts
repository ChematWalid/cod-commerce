import { CarrierNoAnswerError, DISPATCH_ROUTES } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { ParcelRepository } from '../../infrastructure/parcel.repository';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { byHandKit } from './dispatch-by-hand-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { takeoverKit } from './parcel-takeover-kit';

const suite = dispatchSuite(973);
const orders = orderEditKit(suite);
const buyers = orderProcessKit(suite);
const kit = dispatchKit(suite, orders);
const { unconfirmed, saidNeverSent } = takeoverKit(suite, kit);
const { cancelOrder } = byHandKit(suite, kit);

const service = () => suite.app.get(ParcelTakeoverService);
const reportOf = (...trackingNumbers: string[]) => ({ trackingNumbers, reportedAt: new Date() });

/** A parcel planted as unconfirmed, with no call spent on it; `number`: what the carrier has it under. */
async function planted(accountId: string, number?: string) {
  const order = await kit.confirmed();
  const parcelId = await kit.parcel(order, accountId);
  await kit
    .api()
    .sql(`UPDATE parcel SET state = 'failed', reason = 'carrierNoAnswer', "callStartedAt" = now() WHERE id = $1`, [
      parcelId,
    ]);
  const reference = `ref-${order.codOrderId}`;
  if (number !== undefined) fakes.finds.parcels.push({ input: { reference } as never, trackingNumber: number });
  return { order, parcelId };
}

describe('taking over a parcel the carrier never confirmed (issue 662)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('ships the order of one the carrier has, once, and leaves one it does not have', async () => {
    // Arrange
    const found = await unconfirmed(true);
    const missing = await unconfirmed(false);

    // Act: twice, the second time with nothing left to take
    await service().runDue();
    await service().runDue();

    // Assert
    expect(await kit.rowOf(found.parcelId)).toMatchObject({
      state: 'dispatched',
      trackingNumber: found.numberAtCarrier,
      callStartedAt: null,
      reason: null,
    });
    expect(await kit.orderRowOf(found.order)).toMatchObject({ trackingNumber: found.numberAtCarrier });
    expect(await kit.eventsOf(found.order)).toHaveLength(1);
    expect(await kit.rowOf(missing.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('ships the order of one the carrier has although the shelf was emptied meanwhile', async () => {
    const store = suite.fixtures.a.stores[0];
    const variantId = await aTrackedVariant(suite.app, store, 'Emptied shawl', { listPrice: 900, stockOnHand: 2 });
    const placed = await buyers.place(store, variantId, 2);
    await buyers.move(store, placed.orderId, 'Confirmed');
    const empty = () =>
      kit.api().sql('UPDATE stock_level SET "stockOnHand" = 0 WHERE "productVariantId" = $1', [variantId]);

    const { order } = await unconfirmed(true, { ...placed, storeId: store.id });
    await empty();
    await service().runDue();

    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
    expect((await kit.fulfilmentsOf(order)).map(({ state }) => state)).toEqual(['Shipped']);
    expect(await orders.stockOf(variantId)).toEqual({ onHand: 0, allocated: 0 });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it('does not follow the parcel of an order cancelled after "never sent", and moves no unit', async () => {
    const unplaced = await kit.stockIn();
    const { order, parcelId, numberAtCarrier } = await unconfirmed(true);
    await saidNeverSent(parcelId);
    await cancelOrder(order);

    await service().runDue();

    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', foundNumber: numberAtCarrier });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Cancelled', trackingNumber: null });
    expect(await kit.fulfilmentsOf(order)).toMatchObject([{ state: 'Cancelled' }]);
    expect(await kit.eventsOf(order)).toEqual([]);
    expect(await kit.stockIn()).toEqual(unplaced);
  });

  it('adopts nothing for another business, whatever number or account it names (two-business isolation)', async () => {
    // Arrange
    const ofA = await unconfirmed(true);
    const scopeB = await kit.api().scopeOf(suite.fixtures.b);
    const accountOfB = await kit.account('finds', {}, suite.fixtures.b);
    const { finds } = fakes.finds;

    // Act
    await service().byNumbers(scopeB, accountOfB, reportOf(ofA.numberAtCarrier));
    await service().byNumbers(scopeB, ofA.accountId, reportOf(ofA.numberAtCarrier));

    // Assert
    expect(fakes.finds.finds).toBe(finds);
    expect(await kit.rowOf(ofA.parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('takes over a parcel its carrier has, whatever number the report named', async () => {
    // Arrange
    const { accountId, parcelId, numberAtCarrier } = await unconfirmed(true);
    const scope = await kit.api().scopeOf(suite.fixtures.a);

    // Act
    await service().byNumbers(scope, accountId, reportOf('T-of-another-parcel'));

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', trackingNumber: numberAtCarrier });
  });
});

describe('the limits and re-checks of a takeover (issue 662)', { timeout: TEST_TIMEOUT_MS }, () => {
  const scopeOfA = () => kit.api().scopeOf(suite.fixtures.a);

  it('asks about five parcels a report, hears it again for the rest, then leaves them alone', async () => {
    // Arrange
    const accountId = await kit.account('finds');
    for (let count = 0; count < 6; count += 1) await planted(accountId);
    const scope = await scopeOfA();
    const report = reportOf('T-unknown');
    const before = fakes.finds.finds;
    const heard = async () => [await service().byNumbers(scope, accountId, report), fakes.finds.finds - before];

    // Act and assert: the same report, run again as the queue runs it
    expect(await heard()).toEqual(['unanswered', 5]);
    // The carrier takes five calls a second, so the sixth parcel is asked about only once its bucket refills.
    await vi.waitFor(
      async () => {
        expect(await heard()).toEqual(['done', 6]);
      },
      { timeout: 10_000, interval: 250 },
    );
    expect(await heard()).toEqual(['done', 6]);
    // A later report within the minute asks nothing yet, and waits to.
    expect(await service().byNumbers(scope, accountId, reportOf('T-unknown'))).toBe('unanswered');
    expect(fakes.finds.finds - before).toBe(6);
  });

  it('calls once in a minute about a parcel the carrier never answers for, however often reported', async () => {
    const accountId = await kit.account('finds');
    await planted(accountId);
    const scope = await scopeOfA();
    const report = reportOf('T-unknown');
    const before = fakes.finds.finds;
    fakes.finds.onFind = () => Promise.reject(new CarrierNoAnswerError());

    const heard = [];
    for (let time = 0; time < 5; time += 1) heard.push(await service().byNumbers(scope, accountId, report));
    fakes.finds.onFind = () => Promise.resolve();

    expect(heard).toEqual(Array(5).fill('unanswered'));
    expect(fakes.finds.finds - before).toBe(1);
  });

  it('passes by a number dealt with by hand without asking about another parcel, and only in its own business', async () => {
    const accountId = await kit.account('finds');
    const { parcelId } = await planted(accountId);
    await planted(accountId);
    await kit.api().sql(`UPDATE parcel SET "foundNumber" = 'T-by-hand', "handledAt" = now() WHERE id = $1`, [parcelId]);
    const before = fakes.finds.finds;
    const parcels = suite.app.get(ParcelRepository);
    const scopeOfB = await kit.api().scopeOf(suite.fixtures.b);

    const heard = await service().byNumbers(await scopeOfA(), accountId, reportOf('T-by-hand'));

    expect([heard, fakes.finds.finds - before]).toEqual(['done', 0]);
    expect(await parcels.handledAmong(scopeOfB, accountId, ['T-by-hand'])).toEqual([]);
  });

  it('remembers the number it found, and asks no more for another one', async () => {
    const accountId = await kit.account('finds');
    const { parcelId } = await planted(accountId, 'T-kept');
    const scope = await scopeOfA();
    await service().byNumbers(scope, accountId, reportOf('T-unknown'));
    const before = fakes.finds.finds;

    const heard = await service().byNumbers(scope, accountId, reportOf('T-unknown'));

    expect([heard, fakes.finds.finds - before]).toEqual(['done', 0]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', foundNumber: 'T-kept' });
  });

  it('asks hourly, six-hourly after a late "none", and no more after thirty days', async () => {
    const accountId = await kit.account('finds');
    const recent = await planted(accountId);
    const old = await planted(accountId);
    await kit.api().sql(`UPDATE parcel SET "stateAt" = "stateAt" - interval '31 days' WHERE id = $1`, [old.parcelId]);
    const askedAt = async (id: string) => (await kit.rowOf(id))['lookupAt'];
    const passes = (interval: string) =>
      kit.api().sql(
        `UPDATE parcel SET "lookupAt" = "lookupAt" - $2::interval, "nextAttemptAt" = "nextAttemptAt" - $2::interval,
           "callStartedAt" = "callStartedAt" - $2::interval WHERE id = $1`,
        [recent.parcelId, interval],
      );
    /** Whether a run after `interval` asked about the recent parcel again. */
    const asksAfter = async (interval: string) => {
      await passes(interval);
      const seen = await askedAt(recent.parcelId);
      await service().runDue();
      return String(await askedAt(recent.parcelId)) !== String(seen);
    };

    await service().runDue();

    expect(await askedAt(recent.parcelId)).not.toBeNull();
    // The "none" was given just after the create, so it proves nothing yet.
    expect(await asksAfter('0 minutes')).toBe(false);
    expect(await asksAfter('61 minutes')).toBe(true);
    // This one came over an hour after the create: it is proof.
    expect(await asksAfter('61 minutes')).toBe(false);
    expect(await asksAfter('6 hours')).toBe(true);
    expect(await askedAt(old.parcelId)).toBeNull();
  });

  it('takes over an order whose amount changed since, and marks it', async () => {
    const { order, parcelId } = await unconfirmed(true);
    await kit.api().sql('UPDATE cod_order SET total = 1234 WHERE id = $1', [order.codOrderId]);

    await service().runDue();

    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', reasonDetail: 'outdated' });
    const view = await kit.api().rest('GET', DISPATCH_ROUTES.parcel.replace(':id', order.codOrderId));
    expect(view.body).toMatchObject({ parcel: { check: 'amountUnsure' }, doubts: [] });
  });

  it('takes nothing whose number another live parcel already has', async () => {
    const accountId = await kit.account('finds');
    const holder = await planted(accountId);
    await kit
      .api()
      .sql(`UPDATE parcel SET state = 'dispatched', "trackingNumber" = 'T-taken' WHERE id = $1`, [holder.parcelId]);
    const { parcelId } = await planted(accountId, 'T-taken');

    await service().runDue();

    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });

  it('takes nothing over for an account that is being deleted', async () => {
    // Arrange: the delete is done but not committed, so the takeover still reads a live account
    const accountId = await kit.account('finds');
    const { order, parcelId } = await planted(accountId, 'T-deleted');
    const deleting = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await deleting.startTransaction();
    await deleting.query('UPDATE carrier_account SET "deletedAt" = now() WHERE id = $1', [accountId]);

    // Act
    const taking = service().byNumbers(await scopeOfA(), accountId, reportOf('T-deleted'));
    const waiting = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    await vi
      .waitFor(
        async () => {
          expect(await kit.api().sql(waiting)).toHaveLength(1);
        },
        { timeout: 10_000 },
      )
      .finally(() => deleting.commitTransaction());
    await deleting.release();
    await taking;

    // Assert
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Confirmed', trackingNumber: null });
  });

  it('looks again, locked, for a parcel the order got during the lookup', async () => {
    const accountId = await kit.account('finds');
    const { order, parcelId } = await planted(accountId, 'T-late');
    fakes.finds.onFind = async () => {
      fakes.finds.onFind = () => Promise.resolve();
      await kit.parcel(order, accountId);
    };

    await service().byNumbers(await scopeOfA(), accountId, reportOf('T-late'));

    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'failed', trackingNumber: null });
  });
});

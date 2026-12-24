import {
  CARRIER_ACCOUNT_ERROR_CODES as A,
  CARRIER_ROUTES,
  CarrierRateLimitedError,
  DISPATCH_BACKLOG_SOURCE,
  type DispatchBacklogSource,
} from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { CarrierHandover } from '../../application/carrier-handover';
import { failing } from '../fixtures/dispatching-carrier';
import { pathOf, TEST_TIMEOUT_MS } from './carriers-kit';
import { type ConfirmedOrder, dispatchKit, dispatchSuite, fakes } from './dispatch-kit';

const suite = dispatchSuite(979);
const kit = dispatchKit(suite);

/** Holds `statement`'s row in a connection of its own while `work` runs, which gets the way to let it go. */
async function holding<T>(statement: string, id: string, work: (letGo: () => Promise<void>) => Promise<T>): Promise<T> {
  const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await holder.connect();
  await holder.startTransaction();
  try {
    await holder.query(statement, [id]);
    return await work(() => holder.commitTransaction());
  } finally {
    if (holder.isTransactionActive) await holder.rollbackTransaction();
    await holder.release();
  }
}

/** Resolves once `count` sessions of the test database wait for a row lock. */
const untilWaiting = (count: number) =>
  vi.waitFor(
    async () => {
      const waiting = await kit
        .api()
        .sql(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
      expect(waiting).toHaveLength(count);
    },
    { timeout: 10_000 },
  );

const COD_ORDER = 'SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE';
const VENDURE_ORDER = 'SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE';
const ACCOUNT = 'SELECT 1 FROM carrier_account WHERE id = $1 FOR UPDATE';
const STOCK = 'SELECT 1 FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE';

const post = ({ codOrderId }: ConfirmedOrder, agentId: string) =>
  kit.api().rest('POST', '/orders/dispatch', { ids: [codOrderId], agentId });
const parcelsOf = ({ codOrderId }: ConfirmedOrder) =>
  kit.api().sql<{ id: string; state: string }>('SELECT id, state FROM parcel WHERE "codOrderId" = $1', [codOrderId]);
const createsOf = (reference: unknown) => fakes.finds.creates.filter((input) => input.reference === reference).length;

/** Each order of two flows is set up with a lock held from outside, never by a lucky `Promise.all` (napkin Domain 1). */
describe('dispatches at the same moment', { timeout: TEST_TIMEOUT_MS }, () => {
  afterAll(async () => {
    const [found] = await kit
      .api()
      .sql<{ deadlocks: string }>('SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()');
    expect(found?.deadlocks).toBe('0');
  });

  it('two requests for one order open one parcel and one job, and both list it', async () => {
    // Arrange
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');
    kit.jobs.length = 0;

    // Act
    const answers = await holding(COD_ORDER, order.codOrderId, async (letGo) => {
      const both = [post(order, accountId), post(order, accountId)];
      await untilWaiting(2);
      await letGo();
      return Promise.all(both);
    });

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([202, 202]);
    expect(await parcelsOf(order)).toHaveLength(1);
    expect(kit.jobs).toHaveLength(1);
    for (const { body } of answers) {
      expect((await kit.batch(String(body['dispatchBatchId']))).pending).toEqual([order.codOrderId]);
    }
  });

  it('two jobs of one parcel make one carrier call and send one event', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, await kit.account('finds'));

    // Act
    await holding(VENDURE_ORDER, order.orderId, async (letGo) => {
      const both = [kit.run(parcelId), kit.run(parcelId)];
      await untilWaiting(2);
      await letGo();
      await Promise.all(both);
    });

    // Assert
    const parcel = await kit.rowOf(parcelId);
    expect(parcel).toMatchObject({ state: 'dispatched', attempts: 1 });
    expect(createsOf(parcel['reference'])).toBe(1);
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });

  it('a request waits for an account being deleted, then answers 404 and leaves no parcel', async () => {
    // Arrange
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');

    // Act
    const answer = await holding(ACCOUNT, accountId, async (letGo) => {
      const deleting = kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));
      await untilWaiting(1);
      const asking = post(order, accountId);
      await untilWaiting(2);
      await letGo();
      expect((await deleting).status).toBe(204);
      return asking;
    });

    // Assert
    expect(answer).toMatchObject({ status: 404, body: { code: A.NOT_FOUND } });
    expect(await parcelsOf(order)).toEqual([]);
  });

  it('a delete that waits for a request finds its parcel and answers 409', async () => {
    // Arrange: the request holds the account and waits to write its activity, after the parcel
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');

    // Act
    const [asked, deleted] = await holding(COD_ORDER, order.codOrderId, async (letGo) => {
      const asking = post(order, accountId);
      await untilWaiting(1);
      const share = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
      await share.connect();
      await share.startTransaction();
      await share.query('SELECT 1 FROM carrier_account WHERE id = $1 FOR SHARE', [accountId]);
      const deleting = kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, accountId));
      await untilWaiting(2);
      await letGo();
      const first = await asking;
      await share.commitTransaction();
      await share.release();
      return [first, await deleting] as const;
    });

    // Assert
    expect(asked.status).toBe(202);
    expect(deleted).toMatchObject({ status: 409, body: { code: A.BUSY } });
    expect(await parcelsOf(order)).toMatchObject([{ state: 'dispatching' }]);
  });

  it('a cancel that arrives while the job opens the fulfilment is refused, and the order goes out', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, await kit.account('finds'));

    // Act
    const answer = await holding(STOCK, kit.variantId(), async (letGo) => {
      const running = kit.run(parcelId);
      await untilOneWaitsOnALock(suite.app, 'stock_level');
      const cancelling = kit.api().rest('POST', `/orders/cancel/${order.codOrderId}`, {});
      await untilOneWaitsOnALock(suite.app, 'FROM "order" "o"');
      await letGo();
      await running;
      return cancelling;
    });

    // Assert
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Shipped' });
  });

  it('a request that meets the job shipping its order lists the parcel, with no deadlock', async () => {
    // Arrange: the job holds the order and the parcel and waits for `cod_order`, which the request takes first
    const order = await kit.confirmed();
    const accountId = await kit.account('finds');
    const parcelId = await kit.parcel(order, accountId);

    // Act
    const answer = await holding(COD_ORDER, order.codOrderId, async (letGo) => {
      const running = kit.run(parcelId);
      await untilWaiting(1);
      const asking = post(order, accountId);
      await untilWaiting(2);
      await letGo();
      await running;
      return asking;
    });

    // Assert
    expect(answer).toMatchObject({ status: 202, body: { preflightFailures: [] } });
    expect(await parcelsOf(order)).toMatchObject([{ id: parcelId, state: 'dispatched' }]);
  });

  it('a second job of a parcel put off spends no call, and its own next one sends it (issue 623)', async () => {
    // Arrange
    const parcelId = await kit.parcel(await kit.confirmed(), await kit.account('finds'));
    fakes.finds.script.push(failing(new CarrierRateLimitedError(12)));
    await kit.run(parcelId);
    const { reference } = await kit.rowOf(parcelId);

    // Act: one that came late and one of the reconciler, both before the wait is over
    await Promise.all([kit.runNow(parcelId), kit.runNow(parcelId)]);
    const waiting = [createsOf(reference), await kit.rowOf(parcelId)];
    await kit.run(parcelId);

    // Assert
    expect(waiting).toMatchObject([1, { state: 'dispatching', attempts: 1 }]);
    expect(createsOf(reference)).toBe(2);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched', attempts: 2 });
  });

  it('the reconciler leaves a parcel alone while a job holds it, or its next one waits', async () => {
    // Arrange: a job is in the middle of its call, and another parcel was put off for a minute
    const [busy, waiting] = [await kit.confirmed(), await kit.confirmed()];
    const accountId = await kit.account('finds');
    const ids = [await kit.parcel(busy, accountId), await kit.parcel(waiting, accountId)] as const;
    await kit.api().sql(`UPDATE parcel SET "stateAt" = now() - interval '1 hour' WHERE id = ANY($1)`, [ids]);
    await kit.api().sql(`UPDATE parcel SET "nextAttemptAt" = now() + interval '1 minute' WHERE id = $1`, [ids[1]]);
    const backlog = suite.app.get<DispatchBacklogSource>(DISPATCH_BACKLOG_SOURCE, { strict: false });
    // The platform gauge reads the same rows: the oldest one has been dispatching for the hour set above.
    expect(Date.now() - ((await backlog.oldestDispatchingAt())?.getTime() ?? Date.now())).toBeGreaterThan(3_500_000);
    let answer = (): void => undefined;
    const inTheCall = new Promise<void>((reached) => {
      fakes.finds.script.push(async (_input, make) => {
        reached();
        await new Promise<void>((resolve) => (answer = resolve));
        return make();
      });
    });
    const running = kit.run(ids[0]);
    await inTheCall;

    // Act
    const queued = await kit.reconcile('completed');
    await kit.run(ids[0]);
    answer();
    await running;

    // Assert
    for (const id of ids) expect(queued).not.toContain(id);
    const parcel = await kit.rowOf(ids[0]);
    expect(parcel).toMatchObject({ state: 'dispatched', attempts: 1 });
    expect(createsOf(parcel['reference'])).toBe(1);
  });

  it('a job whose lease ran out while it was stuck starts no call once another one took the parcel', async () => {
    // Arrange
    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, await kit.account('neither'));
    const handover = suite.app.get(CarrierHandover);
    const original = handover.run.bind(handover);
    let wake = (): void => undefined;
    const stuck = new Promise<void>((reached) => {
      vi.spyOn(handover, 'run').mockImplementationOnce(async (...args) => {
        reached();
        await new Promise<void>((resolve) => (wake = resolve));
        return original(...args);
      });
    });
    const creates = fakes.neither.creates.length;
    const slow = kit.run(parcelId).catch(() => undefined);
    await stuck;
    await kit.expire(parcelId);

    // Act
    await kit.run(parcelId);
    wake();
    await slow;

    // Assert
    expect(fakes.neither.creates).toHaveLength(creates + 1);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await kit.eventsOf(order)).toHaveLength(1);
  });
});

import { CarrierCalls } from '@cod/plugin-carriers';
import {
  CARRIER_ROUTES,
  TRACKING_ERROR_CODES as C,
  TRACKING_ROUTES as R,
  type CarrierTrackingStatus,
  type UnheardReason,
} from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelsOf } from '../../../carriers/tests/integration/dispatch-parcels';
import { ANSWERING_HTTP, askingTheCarrier } from '../../../carriers/tests/fixtures/answering-http';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { ApplyParcelEventService, PARCEL_EVENT_SCHEMA, TrackingPlugin } from '../../index';

vi.mock('../../../carriers/infrastructure/guarded-carrier-http', () => ({
  guardedCarrierHttp: (signal: AbortSignal) => ANSWERING_HTTP(signal),
}));

const suite = dispatchSuite(1013, { after: [TrackingPlugin], partitionedSchemas: [PARCEL_EVENT_SCHEMA] });
const kit = dispatchKit(suite);
const { aParcel } = parcelsOf(kit);

/** A parcel at a carrier that reports by itself. */
const dispatched = async () => {
  const made = await aParcel('finds', answering({ awaitingValidation: false }));
  await kit.run(made.parcelId);
  await kit.api().asOwner(suite.fixtures.a);
  return made;
};
type Made = Awaited<ReturnType<typeof dispatched>>;

const call = (method: 'PATCH' | 'POST', route: string, id: string, body: object = {}) =>
  kit.api().rest(method, pathOf(route, id), body);
const codeOf = ({ status, body }: Awaited<ReturnType<typeof call>>) => [status, body['code']];
const historyOf = (parcelId: string) =>
  kit.api().sql('SELECT status, source FROM parcel_event WHERE "parcelId" = $1 ORDER BY id', [parcelId]);
const setLogin = ({ accountId }: Made, status: 'active' | 'auth_failed') =>
  kit.api().sql('UPDATE carrier_account SET status = $2 WHERE id = $1', [accountId, status]);
/** What the poll leaves when the carrier says that it cancelled the parcel. */
const setGone = ({ parcelId }: Made, gone: boolean) =>
  kit.api().sql(`UPDATE parcel SET "carrierDeletedAt" = ${gone ? 'now()' : 'NULL'} WHERE id = $1`, [parcelId]);

const setSilent = ({ accountId }: Made, days: number) =>
  kit.api().sql(
    `UPDATE carrier_account SET "silentSince" = now() - make_interval(days => $2::int), "unansweredAt" = now()
     WHERE id = $1`,
    [accountId, days],
  );

/** What silences the carrier for good, as it happens. */
const SILENCED: Readonly<Record<UnheardReason, (made: Made) => Promise<unknown>>> = {
  'login-refused': (made) => setLogin(made, 'auth_failed'),
  'parcel-gone': (made) => setGone(made, true),
  'carrier-silent': (made) => setSilent(made, 15),
  // Refused while the parcel is on the road, so only one that is gone lets its account be deleted (D5105).
  'account-deleted': async (made) => {
    await setGone(made, true);
    expect((await kit.api().rest('DELETE', pathOf(CARRIER_ROUTES.account, made.accountId))).status).toBe(204);
  },
};
const REASONS = Object.keys(SILENCED) as UnheardReason[];

/** What the carrier says of the parcel, as its webhook or the poll brings it. */
const report = async (parcelId: string, status: CarrierTrackingStatus, eventKey: string) =>
  suite.app.get(ApplyParcelEventService).apply(await kit.api().scopeOf(suite.fixtures.a), {
    ...{ parcelId, eventKey, status, rawStatus: `carrier-${status}`, occurredAt: new Date() },
    source: 'carrier',
  });
/** Everything that says where the goods and the money are. */
const booksOf = async ({ order }: Made) => ({
  order: ((row) => [row['status'], row['trackingStatus'], row['deliveredAt'], row['returnedAt']])(
    await kit.orderRowOf(order),
  ),
  stock: await kit.stockIn(),
  movements: (await kit.movementsOf(order)).length,
  payments: await kit.api().sql('SELECT state, amount FROM payment WHERE "orderId" = $1', [order.orderId]),
});

/** Runs `work` while the order's row is held, and lets go once `count` requests wait for it. */
async function whileHeld<T>({ order }: Made, count: number, work: () => Promise<T>, before?: () => Promise<unknown>) {
  const runner = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await runner.startTransaction();
  await runner.query('SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE', [order.orderId]);
  const working = work();
  try {
    await vi.waitFor(
      async () => {
        const waiting = `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        expect(await kit.api().sql(waiting)).toHaveLength(count);
      },
      { timeout: 10_000 },
    );
    await before?.();
  } finally {
    await runner.commitTransaction();
    await runner.release();
  }
  return working;
}

describe('a parcel its carrier reports no more (D5126, D5127)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    Object.assign(fakes.finds.capabilities, { undispatch: true });
  });

  it.each(REASONS)('%s: lets a member say how it ended, by name, and nothing else', async (reason) => {
    // Arrange
    const made = await dispatched();
    const { order, parcelId } = made;
    const id = order.codOrderId;
    const detail = async () => (await kit.api().rest('GET', pathOf(R.parcel, id))).body;
    const working = [await call('POST', R.deliver, id), await call('POST', R.return, id)];
    const before = await detail();
    await SILENCED[reason](made);

    // Act
    const after = await detail();
    const moved = await call('PATCH', R.parcel, id, { trackingStatus: 'in-transit' });
    await kit.api().asOwner(suite.fixtures.b);
    const foreign = [await call('POST', R.deliver, id), await call('POST', R.return, id)];
    await kit.api().asOwner(suite.fixtures.a);
    const delivered = await call('POST', R.deliver, id);

    // Assert
    expect(working.map(codeOf)).toEqual([
      [422, C.NOT_MANUAL_CARRIER],
      [422, C.NOT_MANUAL_CARRIER],
    ]);
    expect(before).toMatchObject({ canDeliver: false, canReturn: false, unheard: null });
    expect(after).toMatchObject({ canDeliver: true, canReturn: true, canUpdateStatus: false, unheard: reason });
    // A deleted account has no credentials left to ask with (issue 764).
    const asks = reason !== 'account-deleted';
    expect(before).toMatchObject({ canUndispatch: true, canRefresh: true });
    expect(after).toMatchObject({ canUndispatch: asks, canRefresh: asks });
    expect(codeOf(moved)).toEqual([422, C.NOT_MANUAL_CARRIER]);
    expect(foreign.map(({ status }) => status)).toEqual([404, 404]);
    expect(delivered.status).toBe(201);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
    const rows = await kit
      .api()
      .sql('SELECT status, source, "actorId" FROM parcel_event WHERE "parcelId" = $1', [parcelId]);
    expect(rows).toEqual([{ status: 'delivered', source: 'staff', actorId: expect.anything() as unknown }]);
  });

  it.each(
    REASONS.flatMap((reason) => [
      { reason, route: R.deliver, said: 'delivered', reported: 'returned' } as const,
      { reason, route: R.return, said: 'returned', reported: 'delivered' } as const,
    ]),
  )(
    '$reason, $said by hand, then the carrier says $reported: it is, and against itself it only warns',
    async ({ reason, route, said, reported }) => {
      const made = await dispatched();
      await SILENCED[reason](made);
      const done = await call('POST', route, made.order.codOrderId);
      await setLogin(made, 'active');
      const card = async () =>
        ((await kit.api().rest('GET', `/orders/${made.order.codOrderId}/parcel`)).body as { parcel: object }).parcel;

      const agreed = await report(made.parcelId, said, 'same');
      const heard = [await report(made.parcelId, reported, 'one'), await report(made.parcelId, reported, 'one')];
      const followed = await card();
      const books = await booksOf(made);
      const itself = await report(made.parcelId, said, 'itself');

      expect(done.status).toBe(201);
      expect([agreed, ...heard, itself]).toEqual(['after-terminal', 'corrected', 'duplicate', 'after-terminal']);
      expect(followed).toMatchObject({ orderDisagrees: false, trackingStatus: reported });
      expect(await card()).toMatchObject({ orderDisagrees: true, trackingStatus: reported });
      expect(await booksOf(made)).toEqual(books);
      expect(books.order.slice(0, 2)).toEqual([reported === 'delivered' ? 'Delivered' : 'Returned', reported]);
      expect(await historyOf(made.parcelId)).toEqual([
        { status: said, source: 'staff' },
        { status: said, source: 'carrier' },
        { status: reported, source: 'carrier' },
        { status: said, source: 'carrier' },
      ]);
    },
  );

  it.each([
    ['login', SILENCED['login-refused'], (made: Made) => setLogin(made, 'active')],
    ['parcel', SILENCED['parcel-gone'], (made: Made) => setGone(made, false)],
  ] as const)("reads the %s under the order's lock, not when the member asked", async (_name, silence, undo) => {
    // Arrange: the carrier is heard again while the request waits for the order
    const made = await dispatched();
    await silence(made);

    // Act
    const asked = await whileHeld(
      made,
      1,
      () => call('POST', R.deliver, made.order.codOrderId),
      () => undo(made),
    );

    // Assert
    expect(codeOf(asked)).toEqual([422, C.NOT_MANUAL_CARRIER]);
    expect(await historyOf(made.parcelId)).toEqual([]);
  });

  it('takes 14 days without an answer, and begins again after one (issue 746)', async () => {
    const [made, other] = [await dispatched(), await dispatched()];
    const id = made.order.codOrderId;
    const shown = async (codOrderId = id) => {
      const { canDeliver, unheard, silentDays } = (await kit.api().rest('GET', pathOf(R.parcel, codOrderId))).body;
      return { canDeliver, unheard, silentDays };
    };
    const open = { canDeliver: false, unheard: null, silentDays: null };
    const scope = await kit.api().scopeOf(suite.fixtures.a);

    const unasked = await shown();
    await setSilent(made, 13);
    const early = [await shown(), codeOf(await call('POST', R.deliver, id))];
    await setSilent(made, 15);
    const late = await shown();
    const beside = await shown(other.order.codOrderId);
    await suite.app.get(CarrierCalls).call(scope, made.accountId, askingTheCarrier);
    const answered = [await shown(), codeOf(await call('POST', R.deliver, id))];

    const refused = [open, [422, C.NOT_MANUAL_CARRIER]];
    expect([unasked, beside]).toEqual([open, open]);
    expect([early, answered]).toEqual([refused, refused]);
    expect(late).toEqual({ canDeliver: true, unheard: 'carrier-silent', silentDays: 15 });
  });

  it('tells the slower of two members that the parcel is finished, and moves it once', async () => {
    // Arrange
    const made = await dispatched();
    await SILENCED['parcel-gone'](made);
    const id = made.order.codOrderId;

    // Act
    const answers = await whileHeld(made, 2, () =>
      Promise.all([call('POST', R.deliver, id), call('POST', R.return, id)]),
    );

    // Assert
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(answers.find(({ status }) => status === 409)?.body['code']).toBe(C.PARCEL_FINISHED);
    expect(await historyOf(made.parcelId)).toHaveLength(1);
  });
});

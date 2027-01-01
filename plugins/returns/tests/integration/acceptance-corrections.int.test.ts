import {
  ACCEPTANCE_ERROR_CODES as A,
  BUSINESS_TIME_ZONE,
  dayOf,
  type PermissionKey,
  RETURN_ERROR_CODES as C,
  TRACKING_ROUTES,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(902);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};
const KEYS: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.acceptance.correct'];

const statesOf = async ({ codOrderId }: ConfirmedOrder) =>
  (await kit.returnsOf(codOrderId)).map(({ kind, state, units }) => [kind, state, ...Object.values(units)]);
const processed = async (returnId: string | null, quantity: number, codOrderId: string) => {
  const goods = await processing.goodsOf(codOrderId);
  const products = [{ ...goods, totalQuantity: quantity, damageQuantity: 0 }];
  const answer = await processing.processReturn(returnId ?? '', { products });
  expect(answer.status, answer.text).toBe(200);
};
const reversedEventsOf = ({ codOrderId }: ConfirmedOrder) =>
  kit
    .api()
    .sql(`SELECT payload FROM outbox_event WHERE topic = 'return.reversed' AND "aggregateId" = $1`, [codOrderId]);

const accepted = async (kept: number, ordered = 3) => {
  const order = await kit.aDelivered(ordered);
  await kit.api().asOwner(suite.fixtures.a);
  const { codOrderId } = order;
  const standing = await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, kept), cash: 3_000 });
  return { ...order, ...standing };
};

describe('correcting what a buyer kept', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it('changes the cash alone and leaves the goods as they were', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;
    const kept = await kit.keptOf(codOrderId, 2);
    const [before] = await kit.returnsOf(codOrderId);

    const answer = await kit.accepted(codOrderId, { kept, cash: 3_500, seen, reason: 'The courier gave more' });

    expect(answer.acceptanceId).not.toBe(seen);
    expect(await kit.returnsOf(codOrderId)).toEqual([before]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptedTotal: 3_500, cash: 3_500 });
    expect((await processing.commentsOf(codOrderId)).map(({ body }) => body)).toEqual(['The courier gave more']);
    expect(await kit.saidOf(codOrderId)).toMatchObject([
      { acceptanceAction: 'record' },
      { acceptanceAction: 'correct' },
    ]);
  });

  it('waits for one more unit in a new return, so nobody processes what they read before (D6610)', async () => {
    const open = await accepted(2);
    const back = await accepted(2);
    await processed(back.refusedReturnId, 1, back.codOrderId);

    for (const { codOrderId, acceptanceId: seen } of [open, back]) {
      await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 1), cash: 2_000, seen, reason: 'One kept' });
    }

    const goods = await processing.goodsOf(open.codOrderId);
    const stale = await processing.processReturn(open.refusedReturnId ?? '', {
      products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }],
    });

    expect(codeOf(stale)).toEqual([409, C.NOT_RETURNED]);
    expect(await statesOf(open)).toEqual([
      ['refused', 'void', 1],
      ['refused', 'open', 2],
    ]);
    expect(await statesOf(back)).toEqual([
      ['refused', 'processed', 1],
      ['refused', 'open', 1],
    ]);
  });

  it('names the processed goods a change contradicts, and undoes them only when it is told to', async () => {
    const order = await accepted(1);
    const { codOrderId, acceptanceId: seen, refusedReturnId } = order;
    await processed(refusedReturnId, 2, codOrderId);
    const body = { kept: await kit.keptOf(codOrderId, 2), cash: 4_000, seen, reason: 'Two were kept' };
    const before = await kit.acceptanceWrites(codOrderId);

    const asked = await kit.send(codOrderId, body);
    const unchanged = await kit.acceptanceWrites(codOrderId);
    const told = await kit.send(codOrderId, { ...body, reverseReturnIds: [refusedReturnId] });

    expect(codeOf(asked)).toEqual([409, A.CONTRADICTED]);
    expect(asked.body).toMatchObject({ mayReverse: true, returns: [{ id: refusedReturnId, restock: 2 }] });
    expect(unchanged).toEqual(before);
    expect(told.status, told.text).toBe(200);
    expect(await statesOf(order)).toEqual([
      ['refused', 'reversed', 2],
      ['refused', 'open', 1],
    ]);
    expect(await reversedEventsOf(order)).toMatchObject([{ payload: { returnId: refusedReturnId, endId: null } }]);
  });

  it('undoes processed goods only for who may', async () => {
    const { codOrderId, acceptanceId: seen, refusedReturnId } = await accepted(1);
    await processed(refusedReturnId, 2, codOrderId);
    const body = { kept: await kit.keptOf(codOrderId, 2), cash: 4_000, seen, reason: 'Two were kept' };
    await kit.api().asMember(suite.fixtures.a, KEYS);
    const before = await kit.acceptanceWrites(codOrderId);

    const asked = await kit.send(codOrderId, body);
    const told = await kit.send(codOrderId, { ...body, reverseReturnIds: [refusedReturnId] });

    expect(asked.body['mayReverse']).toBe(false);
    expect(codeOf(told)).toEqual([403, A.FORBIDDEN]);
    expect(await kit.acceptanceWrites(codOrderId)).toEqual(before);
  });

  it('forgets everything when the buyer took it all, and frees the units', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;

    const undone = await kit.undo(codOrderId, { seen, reason: 'Wrong order' });
    const again = await kit.undo(codOrderId, { seen, reason: 'Wrong order' });

    const { version } = await kit.formOf(codOrderId);
    expect(version).not.toBe(seen);
    expect([undone.body, again.body]).toEqual([
      { acceptanceId: null, version, refusedReturnId: null },
      { acceptanceId: null, version, refusedReturnId: null },
    ]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: null, acceptedTotal: null });
    expect((await kit.unitsOf(codOrderId)).map(({ acceptedQuantity }) => acceptedQuantity)).toEqual([null]);
    expect(await statesOf(order)).toEqual([['refused', 'void', 1]]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [3] });
    expect(await kit.eventsOf(codOrderId)).toMatchObject([{ acceptanceId: seen }, { acceptanceId: null }]);
  });

  it('needs a reason, the key to correct, and what stands now', async () => {
    const { codOrderId, acceptanceId: seen } = await accepted(2);
    const kept = await kit.keptOf(codOrderId, 1);
    const noReason = await kit.send(codOrderId, { kept, cash: 2_000, seen });
    const unseen = await kit.send(codOrderId, { kept, cash: 2_000, seen: null });
    const keys: PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.acceptance.record'];
    await kit.api().asMember(suite.fixtures.a, keys);

    const recorder = await kit.send(codOrderId, { kept, cash: 2_000, seen, reason: 'One kept' });
    const recorderUnseen = await kit.send(codOrderId, { kept, cash: 2_000, seen: null });

    expect(codeOf(noReason)).toEqual([422, A.REASON]);
    expect(codeOf(unseen)).toEqual([409, A.CHANGED]);
    expect(codeOf(recorder)).toEqual([403, A.FORBIDDEN]);
    expect(codeOf(recorderUnseen)).toEqual([409, A.CHANGED]);
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptanceId: seen, acceptedTotal: 3_000 });
  });

  it('is refused in a collection and possible again once that is undone', async () => {
    const order = await accepted(2);
    const { codOrderId, acceptanceId: seen } = order;
    const body = { seen, reason: 'Wrong order' };
    await kit.inCollection(order);

    const during = await kit.undo(codOrderId, body);
    await kit.collectionUndone(order);
    const after = await kit.undo(codOrderId, body);

    expect(codeOf(during)).toEqual([409, 'returns.acceptance-collected']);
    expect(after.status).toBe(200);
  });
});

describe('an acceptance whose parcel ended otherwise (D6612)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const staffDelivered = async () => {
    const order = await kit.confirmed(undefined, 3);
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.api().asOwner(suite.fixtures.a);
    const body = { kept: await kit.keptOf(order.codOrderId, 2), cash: 3_000 };
    return { ...order, parcelId, body, ...(await kit.accepted(order.codOrderId, body)) };
  };
  const correct = async (order: ConfirmedOrder, to: string, body: object = {}) =>
    kit.api().rest('POST', pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId), {
      endId: String((await kit.orderRowOf(order))['endId']),
      ...(to === 'lost' ? { reason: 'Stolen', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) } : {}),
      ...{ to, ...body },
    });

  it.each([
    ['on_the_way', [['refused', 'void', 1]]],
    ['lost', [['refused', 'void', 1]]],
    [
      'returned',
      [
        ['refused', 'void', 1],
        ['undelivered', 'open', 3],
      ],
    ],
  ])('is forgotten with it when it is corrected to %s, and no late request brings it back', async (to, returns) => {
    const order = await staffDelivered();

    const answer = await correct(order, to);
    await kit.consume(order.codOrderId);

    const late = [null, order.version].map((seen) =>
      kit.send(order.codOrderId, { ...order.body, seen, reason: 'Late' }),
    );
    expect(answer.status, answer.text).toBe(201);
    for (const refused of await Promise.all(late)) expect(codeOf(refused)).toEqual([409, A.CHANGED]);
    expect(await kit.storedOf(order.codOrderId)).toMatchObject({ acceptanceId: null, acceptedTotal: null, cash: 0 });
    expect((await kit.unitsOf(order.codOrderId)).map(({ acceptedQuantity }) => acceptedQuantity)).toEqual([null]);
    expect(await statesOf(order)).toEqual(returns);
  });

  it('stands against the carrier when everything was kept, until staff say that the parcel came back', async () => {
    const order = await kit.confirmed(undefined, 3);
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.api().asOwner(suite.fixtures.a);
    const cash = (await kit.formOf(order.codOrderId)).total;
    const { acceptanceId } = await kit.accepted(order.codOrderId, { kept: await kit.keptOf(order.codOrderId), cash });

    await kit.hear(parcelId, 'returned');
    const afterCarrier = await kit.storedOf(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    const answer = await correct(order, 'returned');
    await kit.consume(order.codOrderId);

    expect(afterCarrier).toMatchObject({ status: 'Delivered', acceptanceId, cash });
    expect(answer.status, answer.text).toBe(201);
    expect(await kit.storedOf(order.codOrderId)).toMatchObject({ status: 'Returned', acceptanceId: null, cash: 0 });
    expect((await kit.returnsOf(order.codOrderId)).map(({ kind }) => kind)).toEqual(['undelivered']);
  });

  it('keeps refused goods that are back when the rest came back too, until it was delivered after all', async () => {
    const order = await staffDelivered();
    await processed(order.refusedReturnId, 1, order.codOrderId);

    const cameBack = await correct(order, 'returned');
    await kit.consume(order.codOrderId);
    const back = await statesOf(order);
    const asked = await correct(order, 'delivered');
    const told = await correct(order, 'delivered', { reverseReturnIds: [order.refusedReturnId] });

    expect(cameBack.status, cameBack.text).toBe(201);
    expect(back).toEqual([
      ['refused', 'processed', 1],
      ['undelivered', 'open', 2],
    ]);
    expect(asked.status).toBe(409);
    expect(told.status, told.text).toBe(201);
    expect(await statesOf(order)).toEqual([
      ['refused', 'reversed', 1],
      ['undelivered', 'void', 2],
    ]);
  });

  it('is not undone by a carrier that reports the refused goods as returned (D6613)', async () => {
    const order = await staffDelivered();

    await kit.hear(order.parcelId, 'returned');

    expect(await kit.storedOf(order.codOrderId)).toMatchObject({ status: 'Delivered', acceptedTotal: 3_000 });
    expect(await statesOf(order)).toEqual([['refused', 'open', 1]]);
  });

  it('is recorded on an order whose end nobody can name any more', async () => {
    const { codOrderId } = await kit.aDelivered(3);
    await kit.set(codOrderId, '"endId" = NULL');
    for (const table of ['parcel_end', 'parcel_event']) {
      await kit.api().sql(`DELETE FROM ${table} WHERE "codOrderId" = $1`, [codOrderId]);
    }

    const { refusedReturnId } = await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 2), cash: 3_000 });

    expect(refusedReturnId).not.toBeNull();
    expect(await kit.storedOf(codOrderId)).toMatchObject({ acceptedTotal: 3_000 });
  });

  it('forgets the cash of a returned parcel once it was delivered after all', async () => {
    const order = await kit.confirmed(undefined, 2);
    await kit.hear(await kit.dispatched(order), 'returned', { source: 'staff', actorId: 1 });
    await kit.api().asOwner(suite.fixtures.a);
    await kit.accepted(order.codOrderId, { kept: [], cash: 500 });

    const answer = await correct(order, 'delivered');

    const stored = await kit.storedOf(order.codOrderId);
    expect(answer.status, answer.text).toBe(201);
    expect(stored).toMatchObject({ status: 'Delivered', acceptanceId: null, returnedCash: null });
    expect(stored?.cash).toBe(stored?.total);
  });
});

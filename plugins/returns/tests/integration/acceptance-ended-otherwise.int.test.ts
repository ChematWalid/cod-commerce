import { ACCEPTANCE_ERROR_CODES as A, BUSINESS_TIME_ZONE, dayOf, TRACKING_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(904);
const dispatching = dispatchKit(suite);
const processing = processKit(dispatching);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...acceptanceKit(dispatching),
};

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
    expect(await kit.statesOf(order)).toEqual(returns);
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
    await processing.cameBack(order.refusedReturnId, 1, order.codOrderId);

    const cameBack = await correct(order, 'returned');
    await kit.consume(order.codOrderId);
    const back = await kit.statesOf(order);
    const asked = await correct(order, 'delivered');
    const told = await correct(order, 'delivered', { reverseReturnIds: [order.refusedReturnId] });

    expect(cameBack.status, cameBack.text).toBe(201);
    expect(back).toEqual([
      ['refused', 'processed', 1],
      ['undelivered', 'open', 2],
    ]);
    expect(asked.status).toBe(409);
    expect(told.status, told.text).toBe(201);
    expect(await kit.statesOf(order)).toEqual([
      ['refused', 'reversed', 1],
      ['undelivered', 'void', 2],
    ]);
  });

  it('is not undone by a carrier that reports the refused goods as returned (D6613)', async () => {
    const order = await staffDelivered();

    await kit.hear(order.parcelId, 'returned');

    expect(await kit.storedOf(order.codOrderId)).toMatchObject({ status: 'Delivered', acceptedTotal: 3_000 });
    expect(await kit.statesOf(order)).toEqual([['refused', 'open', 1]]);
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

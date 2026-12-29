import { BUSINESS_TIME_ZONE, dayOf, TRACKING_ERROR_CODES as T, TRACKING_ROUTES } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { CORRECT } from '../../../tracking/tests/integration/correct-end-kit';
import { consumerKit } from './consumer-kit';
import { codeOf, processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(1012);
const dispatching = dispatchKit(suite);
const kit = {
  ...dispatching,
  ...returnsKit(suite, dispatching),
  ...consumerKit(suite, dispatching),
  ...processKit(dispatching),
};
type Sent = ConfirmedOrder & { readonly parcelId: string };

const endIdOf = async (order: ConfirmedOrder) => String((await kit.orderRowOf(order))['endId']);
const correct = async (order: ConfirmedOrder, to: string, body: object = {}) =>
  kit.api().rest('POST', pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId), {
    ...{ endId: await endIdOf(order), to },
    ...body,
  });
const aLoss = () => ({ reason: 'Stolen', lostAt: dayOf(new Date(), BUSINESS_TIME_ZONE) });
const stateOf = async ({ codOrderId }: ConfirmedOrder) =>
  (await kit.returnsOf(codOrderId)).map(({ kind, state }) => [kind, state]);
const reversedEventsOf = ({ codOrderId }: ConfirmedOrder) =>
  kit
    .api()
    .sql<{ payload: Record<string, unknown> }>(
      `SELECT payload FROM outbox_event WHERE topic = 'return.reversed' AND "aggregateId" = $1 ORDER BY id`,
      [codOrderId],
    );

const processAMissingUnit = async (order: ConfirmedOrder) => {
  const open = (await kit.returnsOf(order.codOrderId)).find(({ state }) => state === 'open');
  const goods = await kit.goodsOf(order.codOrderId);
  const answer = await kit.processReturn(open?.id ?? '', {
    products: [{ ...goods, totalQuantity: 1, damageQuantity: 0 }],
  });
  expect(answer.status).toBe(200);
  return open?.id ?? '';
};
const cameBack = async (): Promise<Sent> => {
  const order = await kit.confirmed(undefined, 2);
  const parcelId = await kit.dispatched(order);
  await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
  await kit.consume(order.codOrderId);
  await kit.api().asOwner(suite.fixtures.a);
  return { ...order, parcelId };
};

describe('the returns of a parcel whose end is corrected', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  it.each(['on_the_way', 'delivered'])(
    'voids the open return of goods that are %s, which then cannot be processed',
    async (to) => {
      const order = await cameBack();
      const [open] = await kit.returnsOf(order.codOrderId);

      const answer = await correct(order, to);
      await kit.consume(order.codOrderId);
      const late = await kit.processAll([open?.id ?? ''], 'restock');

      expect(answer.status).toBe(201);
      expect(await stateOf(order)).toEqual([['undelivered', 'void']]);
      expect(late.body['results']).toMatchObject([{ id: open?.id, status: 'failed' }]);
      expect(await reversedEventsOf(order)).toEqual([]);
    },
  );

  it.each([
    ['on_the_way', []],
    ['delivered', []],
    ['lost', []],
  ])('opens nothing when the end is heard only after it was corrected to %s', async (to, expected) => {
    const order = await kit.confirmed(undefined, 2);
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    await kit.api().asOwner(suite.fixtures.a);

    const answer = await correct(order, to, to === 'lost' ? aLoss() : {});
    await kit.consume(order.codOrderId);

    expect(answer.status).toBe(201);
    expect(await stateOf(order)).toEqual(expected);
  });

  it('opens one return when both ends are heard only after the correction to returned', async () => {
    const order = await kit.confirmed(undefined, 2);
    const parcelId = await kit.dispatched(order);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.api().asOwner(suite.fixtures.a);

    await correct(order, 'returned');
    await kit.consume(order.codOrderId);

    expect(await stateOf(order)).toEqual([['undelivered', 'open']]);
  });

  it('names a processed return it contradicts, and reverses it once when the member agrees', async () => {
    const order = await cameBack();
    const id = await processAMissingUnit(order);
    const endId = await endIdOf(order);
    const before = await kit.writtenFor(order.codOrderId);

    const asked = await correct(order, 'delivered');
    const untouched = await kit.writtenFor(order.codOrderId);
    const agreed = await correct(order, 'delivered', { reverseReturnIds: [id] });

    expect(codeOf(asked)).toEqual([409, T.RETURNS_CONTRADICTED]);
    expect(asked.body).toMatchObject({
      mayReverse: true,
      returns: [{ id, kind: 'undelivered', restock: 1, damaged: 0, missing: 1 }],
    });
    expect(untouched).toEqual(before);
    expect(agreed.status).toBe(201);
    expect(await stateOf(order)).toEqual([['undelivered', 'reversed']]);
    expect((await reversedEventsOf(order)).map(({ payload }) => payload)).toMatchObject([{ returnId: id, endId }]);
    const after = await kit.writtenFor(order.codOrderId);
    expect([after.lines, after.events]).toEqual([before.lines, before.events]);
  });

  it('says who may agree to a member who cannot, and undoes nothing', async () => {
    const order = await cameBack();
    const id = await processAMissingUnit(order);
    await kit.api().asMember(suite.fixtures.a, CORRECT);

    const answer = await correct(order, 'on_the_way', { reverseReturnIds: [id] });

    expect(codeOf(answer)).toEqual([409, T.RETURNS_CONTRADICTED]);
    expect(answer.body['mayReverse']).toBe(false);
    expect(await stateOf(order)).toEqual([['undelivered', 'processed']]);
    expect(await kit.orderRowOf(order)).toMatchObject({ status: 'Returned', trackingStatus: 'returned' });
  });

  it('is never reversed by the carrier, which only warns', async () => {
    const order = await cameBack();
    await processAMissingUnit(order);

    expect(await kit.hear(order.parcelId, 'delivered', { rawStatus: 'Livré' })).toBe('after-terminal');

    expect(await stateOf(order)).toEqual([['undelivered', 'processed']]);
    expect(await kit.rowOf(order.parcelId)).toMatchObject({
      trackingStatus: 'returned',
      disputedAt: expect.any(Date) as Date,
    });
  });

  it('opens and processes a second return when the goods come back after all', async () => {
    const order = await cameBack();
    const first = await processAMissingUnit(order);
    await correct(order, 'on_the_way', { reverseReturnIds: [first] });

    await kit.hear(order.parcelId, 'returned', { rawStatus: 'Retour', eventKey: 'came back' });
    await kit.consume(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    const second = await processAMissingUnit(order);

    expect(second).not.toBe(first);
    expect(await stateOf(order)).toEqual([
      ['undelivered', 'reversed'],
      ['undelivered', 'processed'],
    ]);
    expect(await kit.processedEventsOf(order.codOrderId)).toHaveLength(2);
    expect(await reversedEventsOf(order)).toHaveLength(1);
  });

  it('is corrected or processed, never both, when they come at once', async () => {
    const order = await cameBack();
    const [open] = await kit.returnsOf(order.codOrderId);
    const endId = await endIdOf(order);
    const path = pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId);

    const [correction, processing] = await kit.whileHeld(
      order.codOrderId,
      () => [kit.api().rest('POST', path, { endId, to: 'on_the_way' }), kit.processAll([open?.id ?? ''], 'restock')],
      () => Promise.resolve(),
    );

    const [result] = processing?.body['results'] as { status: string }[];
    const isProcessed = result?.status !== 'failed';
    expect(correction?.status).toBe(isProcessed ? 409 : 201);
    expect(await stateOf(order)).toEqual([['undelivered', isProcessed ? 'processed' : 'void']]);
  });

  it('leaves the returns of business B alone', async () => {
    const order = await cameBack();
    const id = await processAMissingUnit(order);
    await kit.api().asOwner(suite.fixtures.b);

    expect((await correct(order, 'on_the_way', { reverseReturnIds: [id] })).status).toBe(404);

    expect(await stateOf(order)).toEqual([['undelivered', 'processed']]);
  });
});

describe('the exchange whose parcel is corrected', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const exchangeDelivered = async () => {
    const original = await kit.aDelivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    const parcelId = await kit.dispatched(exchange);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.consume(exchange.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    return { original, exchange };
  };

  it.each([
    ['on_the_way', 'planned'],
    ['returned', 'void'],
  ])('its return is not open when it is %s: %s', async (to, state) => {
    const { original, exchange } = await exchangeDelivered();
    const before = await stateOf(original);

    const answer = await correct(exchange, to);
    await kit.consume(exchange.codOrderId);

    expect([before, answer.status]).toEqual([[['exchange', 'open']], 201]);
    expect(await stateOf(original)).toEqual([['exchange', state]]);
  });

  it('its return is void when it was marked Delivered by hand, came back, and was lost after all', async () => {
    const original = await kit.aDelivered(2);
    const itemId = await kit.lineOf(original.codOrderId);
    const exchange = await kit.exchanged(original, [{ itemId, quantity: 2 }]);
    const parcelId = await kit.dispatched(exchange);
    await kit.moveFulfilment(exchange, 'Delivered');
    await kit.consume(exchange.codOrderId);
    const marked = await stateOf(original);

    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    await kit.consume(exchange.codOrderId);
    const cameBackAfterAll = await stateOf(original);
    await kit.api().asOwner(suite.fixtures.a);
    const answer = await correct(exchange, 'lost', aLoss());
    await kit.consume(exchange.codOrderId);

    expect([marked, cameBackAfterAll]).toEqual([[['exchange', 'open']], [['exchange', 'void']]]);
    expect(answer.status).toBe(201);
    expect(await stateOf(original)).toEqual([['exchange', 'void']]);
    await kit.opened(original.codOrderId, { itemId, quantity: 2 });
  });

  it('its processed return is reversed, and planned again for when it is delivered', async () => {
    const { original, exchange } = await exchangeDelivered();
    const id = await processAMissingUnit(original);

    const asked = await correct(exchange, 'on_the_way');
    const agreed = await correct(exchange, 'on_the_way', { reverseReturnIds: [id] });

    expect(asked.body['returns']).toMatchObject([{ id, kind: 'exchange' }]);
    expect(agreed.status).toBe(201);
    expect(await stateOf(original)).toEqual([
      ['exchange', 'reversed'],
      ['exchange', 'planned'],
    ]);
  });

  it('is told to staff when the order it exchanges was never delivered', async () => {
    const { original, exchange } = await exchangeDelivered();
    await kit.api().sql('UPDATE parcel_end SET source = $2 WHERE "parcelId" = $1', [original.parcelId, 'staff']);

    const answer = await correct(original, 'on_the_way');

    expect(answer.status).toBe(201);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([
      { state: 'open', exchangeOrderId: exchange.codOrderId, conflictAt: expect.any(Date) as Date },
    ]);
  });

  it('is no longer told to staff once the order it exchanges is delivered again', async () => {
    const { original } = await exchangeDelivered();
    await kit.api().sql('UPDATE parcel_end SET source = $2 WHERE "parcelId" = $1', [original.parcelId, 'staff']);
    await correct(original, 'on_the_way');

    await kit.hear(original.parcelId, 'delivered', { rawStatus: 'Livré', eventKey: 'delivered after all' });
    await kit.consume(original.codOrderId);

    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([{ state: 'open', conflictAt: null }]);
  });
});

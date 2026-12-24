import { RETURN_ERROR_CODES as C } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { fixedLinesKit } from '../../../order-ops/tests/integration/fixed-lines-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf, type RestAnswer } from '../../../order-ops/tests/integration/settings-api-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit, refusalOf } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(993);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const { placeFor } = fixedLinesKit(suite, orders);

const nothing = () => Promise.resolve();

/** Each race is held on the original's row until every side waits, so none depends on luck. */
describe('exchanges of one order at once', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));
  afterAll(async () => {
    const [found] = await kit
      .api()
      .sql<{ deadlocks: string }>('SELECT deadlocks::text FROM pg_stat_database WHERE datname = current_database()');
    expect(found?.deadlocks).toBe('0');
  });

  const ready = async (original: ConfirmedOrder) => {
    const { codOrderId } = original;
    const itemId = await kit.lineOf(codOrderId);
    const { body } = await kit.quotedBody(codOrderId, [{ itemId, quantity: 1 }]);
    return { original, codOrderId, itemId, body };
  };
  const anOrder = async () => ready(await kit.aDelivered(2));
  /** The same of the buyer `phone`. */
  const anOrderOf = async (phone: string) => {
    const placed = { ...(await placeFor(phone, 2)), storeId: suite.fixtures.a.stores[0].id };
    await kit.confirm(placed);
    return ready(await kit.arrived(placed));
  };
  const exchangesOf = (codOrderId: string) =>
    kit.api().sql<{ id: string }>('SELECT id FROM cod_order WHERE "exchangeOfOrderId" = $1', [codOrderId]);

  it('places one of two, and the other hears that the order is exchanged', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();
    const stock = await kit.stockIn();

    // Act
    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body), kit.place(codOrderId, body)],
      nothing,
    );

    // Assert
    expect(answers.map(refusalOf).sort()).toEqual([
      [201, undefined],
      [409, 'returns.exchange-already-exchanged'],
    ]);
    const placed = answers.find(({ status }) => status === 201);
    expect(await exchangesOf(codOrderId)).toEqual([{ id: fieldsOf(placed ?? { status: 0, body: {} })['id'] }]);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
    expect((await kit.stockIn()).allocated).toBe(stock.allocated + 1);
  });

  it('answers one order to a double click', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();
    const key = randomUUID();

    // Act: the first waits for the original, the second for the first one's key
    const answers = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body, key), kit.place(codOrderId, body, key)],
      nothing,
    );

    // Assert
    expect(answers.map(({ status }) => status)).toEqual([201, 201]);
    const ids = answers.map((answer) => fieldsOf(answer)['id']);
    expect(await exchangesOf(codOrderId)).toEqual([{ id: ids[0] }]);
    expect(ids[1]).toBe(ids[0]);
    expect(await kit.linksOf(codOrderId)).toHaveLength(1);
  });

  it('gives the goods to an exchange or to a return of the same order, never to both', async () => {
    // Arrange
    const { codOrderId, itemId, body } = await anOrder();

    // Act
    const [exchanged, opened] = await kit.whileHeld<{ status: number; body: unknown }>(
      codOrderId,
      () => [kit.place(codOrderId, body), kit.open(codOrderId, [{ itemId, quantity: 2 }])],
      nothing,
    );

    // Assert
    const codes = [exchanged, opened].map((answer) => refusalOf(answer ?? { status: 0, body: {} }));
    expect([
      [
        [201, undefined],
        [409, C.IN_PROGRESS],
      ],
      [
        [409, 'returns.exchange-in-progress'],
        [201, undefined],
      ],
    ]).toContainEqual(codes);
    expect(await kit.returnsOf(codOrderId)).toHaveLength(1);
  });

  it('sees goods that came back while it waited for the order', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();

    // Act
    const [answer] = await kit.whileHeld(
      codOrderId,
      () => [kit.place(codOrderId, body)],
      (sql) => sql('UPDATE cod_order SET "returnedAt" = now() WHERE id = $1', [codOrderId]),
    );

    // Assert
    expect(refusalOf(answer ?? { status: 0, body: {} })).toEqual([409, 'returns.exchange-not-delivered']);
    expect(await exchangesOf(codOrderId)).toEqual([]);
  });

  it('exchanges two orders of the same goods at once without a deadlock', async () => {
    // Arrange: two buyers; both allocate the same variant once their originals are free
    const [first, second] = [await anOrderOf('0555778801'), await anOrderOf('0555778802')];
    const stock = await kit.stockIn();

    // Act
    const answers = await kit.whileHeld(
      [first.codOrderId, second.codOrderId],
      () => [kit.place(first.codOrderId, first.body), kit.place(second.codOrderId, second.body)],
      nothing,
    );

    // Assert
    expect(answers.map(refusalOf)).toEqual([
      [201, undefined],
      [201, undefined],
    ]);
    expect((await kit.stockIn()).allocated).toBe(stock.allocated + 2);
  });

  it('places an exchange while another order of the same goods is handed over', async () => {
    // Arrange
    const { codOrderId, body } = await anOrder();
    const other = await kit.confirmed();
    const parcelId = await kit.parcel(other, await kit.account('finds'));

    // Act
    const [answer] = await kit.whileHeld<unknown>(
      [codOrderId, other.codOrderId],
      () => [kit.place(codOrderId, body), kit.run(parcelId)],
      nothing,
    );

    // Assert
    expect(refusalOf(answer as RestAnswer)).toEqual([201, undefined]);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
  });

  it('opens the return of a delivered exchange once, while staff ask for another', async () => {
    // Arrange: nobody has heard yet that the exchange was delivered
    const { original, codOrderId, itemId, body } = await anOrder();
    const exchange = await kit.exchange(codOrderId, [{ itemId, quantity: 1 }]);
    await kit.hear(await kit.sent(exchange), 'delivered');

    // Act
    const [answer] = await kit.whileHeld<unknown>(
      codOrderId,
      () => [kit.place(codOrderId, body), kit.consume(exchange.codOrderId)],
      nothing,
    );

    // Assert
    expect(refusalOf(answer as RestAnswer)).toEqual([409, 'returns.exchange-already-exchanged']);
    expect(await kit.returnsOf(original.codOrderId)).toMatchObject([{ kind: 'exchange', state: 'open' }]);
    expect(await exchangesOf(codOrderId)).toEqual([{ id: exchange.codOrderId }]);
  });
});
